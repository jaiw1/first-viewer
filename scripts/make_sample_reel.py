# Draws the sample reel (an original 20 second vertical clip) with numpy and pipes it to ffmpeg.
# Only needed if you want to change the clip. The finished file is samples/the-egg.mp4.
import subprocess, sys, wave, os
import numpy as np

W, H, FPS, DUR = 540, 960, 30, 20.0
WALL, WALL2, SHELF, SHELF2 = (38, 84, 92), (31, 70, 78), (226, 121, 54), (176, 84, 32)
EGG, EGG2, INK, FLOOR, CUP, BOOK, BOOK2 = (246, 236, 214), (222, 204, 170), (28, 34, 38), (196, 178, 140), (232, 196, 72), (190, 60, 58), (240, 226, 200)
here = os.path.dirname(os.path.abspath(__file__))
out = os.path.join(here, '..', 'samples', 'the-egg.mp4')

class Frame:
    def __init__(s, bg, zoom=1.0, cx=W/2, cy=H/2):
        s.p = np.empty((H, W, 3), np.float32); s.p[:] = bg; s.z, s.cx, s.cy = zoom, cx, cy
    def to(s, x, y): return (x - s.cx) * s.z + W/2, (y - s.cy) * s.z + H/2
    def paint(s, x0, y0, x1, y1, sdf, col, a=1.0):
        x0, y0, x1, y1 = max(0, int(x0)-2), max(0, int(y0)-2), min(W, int(x1)+3), min(H, int(y1)+3)
        if x1 <= x0 or y1 <= y0: return
        yy, xx = np.mgrid[y0:y1, x0:x1].astype(np.float32)
        m = np.clip(0.5 - sdf(xx, yy), 0, 1)[..., None] * a
        s.p[y0:y1, x0:x1] = s.p[y0:y1, x0:x1] * (1 - m) + np.array(col, np.float32) * m
    def rect(s, x, y, w, h, col, r=0, a=1.0):
        X, Y = s.to(x, y); w, h, r = w*s.z/2, h*s.z/2, r*s.z
        def f(u, v):
            dx, dy = abs(u-X-w)-w+r, abs(v-Y-h)-h+r
            return np.hypot(np.maximum(dx, 0), np.maximum(dy, 0)) + np.minimum(np.maximum(dx, dy), 0) - r
        s.paint(X, Y, X+2*w, Y+2*h, f, col, a)
    def ell(s, x, y, rx, ry, col, ang=0.0, a=1.0, egg=0.0, ox=0.0, oy=0.0):
        # an ellipse turned by ang around (x, y); ox, oy move it inside the turned frame
        X, Y = s.to(x, y); rx, ry, ox, oy = rx*s.z, ry*s.z, ox*s.z, oy*s.z
        c, n = np.cos(ang), np.sin(ang); R = max(rx, ry) + abs(ox) + abs(oy) + 2
        def f(u, v):
            du, dv = u-X, v-Y; q, t = du*c+dv*n-ox, -du*n+dv*c-oy
            k = 1 + egg * t / ry
            return (np.hypot(q/(rx*k), t/ry) - 1) * min(rx, ry)
        s.paint(X-R, Y-R, X+R, Y+R, f, col, a)

def egg(f, x, y, ang=0.0, sx=1.0, sy=1.0, eyes=None, look=0.0):
    rx, ry = 44*sx, 58*sy
    f.ell(x, y, rx, ry, EGG2, ang, egg=0.12)
    f.ell(x, y, rx*0.9, ry*0.92, EGG, ang, egg=0.12, ox=-3, oy=-3)
    if eyes is not None:
        for d in (-13, 13):
            f.ell(x, y, 7, max(0.8, 9*eyes), INK, ang, ox=d + look*6, oy=-8)

def room(f, behind=None):
    for i in range(-2, 8): f.rect(i*108 - 10, -400, 54, 1800, WALL2)
    if behind: behind()
    f.rect(-300, 600, 690, 30, SHELF, 4); f.rect(-300, 624, 690, 12, SHELF2, 4)
    f.rect(60, 636, 22, 90, SHELF2); f.rect(300, 636, 22, 90, SHELF2)
    f.rect(20, 470, 34, 130, BOOK, 3); f.rect(56, 490, 26, 110, BOOK2, 3); f.rect(84, 460, 30, 140, CUP, 3)

smooth = lambda u: (lambda v: v*v*(3-2*v))(min(1.0, max(0.0, u)))
EDGE = 384

def draw(t):
    if t < 6.0:                                  # rolls in, slows down near the edge
        f = Frame(WALL, 1.0 + 0.25*smooth((t-3.5)/2.5), W/2 + 60*smooth((t-3.5)/2.5), H/2 + 40*smooth((t-3.5)/2.5)); room(f)
        u = smooth(t/6.0) if t > 0 else 0
        x = 150 + (EDGE-14-150)*u
        egg(f, x, 545 + 8*abs(np.sin((x-150)/44)), (x-150)/50.0)
    elif t < 11.6:                               # teeters. Nothing else happens.
        u = (t-6.0)/5.6; z = 1.25 + 0.75*smooth(u)
        f = Frame(WALL, z, W/2 + 60 + 40*smooth(u), H/2 + 40 + 20*smooth(u)); room(f)
        a = (EDGE-14-150)/50.0; amp = 0.10 + 0.34*u
        w = amp*np.sin(2*np.pi*(0.75*(t-6.0)))
        egg(f, EDGE-14 + 26*w, 545 + 6*abs(w), a - a + w*1.1 + (0 if t > 6.4 else (a % 6.283)*(1-(t-6)/0.4)))
    elif t < 12.1:                               # falls
        f = Frame(WALL, 2.0, W/2 + 100, H/2 + 60 + 500*smooth((t-11.6)/0.5)); room(f)
        d = t-11.6; egg(f, EDGE + 40*d + 14, 545 + 1900*d*d, 0.6 + 5*d)
    elif t < 15.8:                               # floor: it bounces
        f = Frame(WALL, 1.0); [f.rect(i*108-10, 0, 54, 700, WALL2) for i in range(6)]
        f.rect(0, 700, W, 300, FLOOR); f.rect(0, 700, W, 8, (164, 146, 108))
        d = t-12.1; base = 700-58
        if d < 0.35: y, sq, an = -80 + (base+80)*(d/0.35)**2, 1.08, 3*d
        else:
            k, y, sq, an = d-0.35, base, 1.0, 0.0
            for h, T in ((330, 0.9), (170, 0.62), (60, 0.36)):
                if k < T:
                    y = base - h*4*(k/T)*(1-k/T); sq = 1 - 0.42*np.exp(-k*22); an = 0.28*np.sin(k*7); break
                k -= T
            else: sq = 1 + 0.10*np.exp(-k*6)*np.cos(k*30) - 0.0
        sh = 1 - min(1, (base-y)/500)
        f.ell(W/2, 706, 60*sh+10, 9*sh+2, (140, 122, 88), a=0.8)
        e = smooth((d-2.35)/0.12) if d > 2.35 else None
        if e is not None and 3.1 < d < 3.2: e = 0.1
        look = 0 if d < 2.7 else (-1 if d < 3.15 else 1)
        egg(f, W/2, y + 58*(1-sq), an, 2-sq if sq < 1 else 1/sq, sq, e, look)
    elif t < 18.9:                               # the empty shelf, for too long
        f = Frame(WALL, 1.0); room(f)
    else:                                        # up it comes
        d = t-18.9; f = Frame(WALL, 1.0)
        up = 1 - np.exp(-d*9)*np.cos(d*20)
        room(f, lambda: egg(f, 262, 690 - 118*up, 0.05*np.sin(d*12), 1, 1, 1.0 if not 0.55 < d < 0.63 else 0.1, 0.5))
    return f.p

def sound():
    r = 44100; n = int(DUR*r); t = np.arange(n)/r; a = np.zeros(n)
    rng = np.random.default_rng(3)
    def add(at, sig, g=1.0):
        i = int(at*r); m = min(len(sig), n-i); a[i:i+m] += g*sig[:m]
    noise = np.convolve(rng.normal(0, 1, n), np.ones(60)/60, 'same')
    a += noise*0.5*np.where(t < 6.0, np.clip(t*2, 0, 1)*np.clip((6-t)/2.2, 0, 1), 0)     # rolling
    for k in range(16):                                                                   # creaks while it wobbles
        at = 6.0 + k*0.667/2 + 0.05; L = np.arange(int(0.16*r))/r
        add(at, np.sin(2*np.pi*(210+k*13+60*L)*L)*np.exp(-L*26), 0.10 + 0.02*k)
    L = np.arange(int(0.5*r))/r; add(11.6, np.sin(2*np.pi*(900*L - 620*L*L))*np.clip(1-L/0.5, 0, 1), 0.16)
    for at, g in ((12.45, 0.8), (13.35, 0.5), (13.97, 0.3)):                                # boing
        L = np.arange(int(0.55*r))/r; ph = 2*np.pi*np.cumsum(150 + 130*np.exp(-L*5) + 34*np.sin(2*np.pi*13*L))/r
        add(at, np.sin(ph)*np.exp(-L*6.5), g)
    for at in (14.45, 18.95):
        L = np.arange(int(0.22*r))/r; add(at, np.sin(2*np.pi*(520 + 900*L)*L)*np.exp(-L*14), 0.4)
    a += noise*0.03
    return (np.clip(a, -1, 1)*0.85*32767).astype('<i2')

if len(sys.argv) > 1 and sys.argv[1] == 'stills':     # contact sheet for checking
    ts = [0.6, 3, 5.6, 7.3, 10.7, 11.8, 12.46, 12.9, 14.9, 17, 19.05, 19.8]
    sheet = np.concatenate([np.concatenate([draw(t)[::2, ::2] for t in ts[i:i+6]], 1) for i in (0, 6)], 0)
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{sheet.shape[1]}x{sheet.shape[0]}', '-i', '-', '-frames:v', '1', sys.argv[2]], input=sheet.clip(0, 255).astype(np.uint8).tobytes(), check=True)
    sys.exit()

wav = os.path.join(here, '..', 'samples', 'egg.wav')
with wave.open(wav, 'wb') as w: w.setnchannels(1); w.setsampwidth(2); w.setframerate(44100); w.writeframes(sound().tobytes())
p = subprocess.Popen(['ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{W}x{H}', '-r', str(FPS), '-i', '-', '-i', wav,
    '-vf', 'scale=1080:1920:flags=lanczos', '-c:v', 'libx264', '-crf', '21', '-preset', 'veryfast', '-threads', '2', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '96k', '-movflags', '+faststart', '-shortest', out], stdin=subprocess.PIPE)
for i in range(int(DUR*FPS)): p.stdin.write(draw(i/FPS).clip(0, 255).astype(np.uint8).tobytes())
p.stdin.close(); p.wait(); os.remove(wav); print('wrote', out)
