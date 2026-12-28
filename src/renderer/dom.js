'use strict';

// h('button.primary', { onclick }, 'Text', child)
function h(spec, attrs, ...children) {
  const [tag, ...classes] = spec.split('.');
  const el = document.createElement(tag || 'div');
  if (classes.length) el.className = classes.join(' ');
  if (attrs && (attrs instanceof Node || typeof attrs !== 'object' || Array.isArray(attrs))) { children.unshift(attrs); attrs = null; }
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k in el && k !== 'list' && typeof v !== 'string') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...children.flat(3).filter((c) => c !== null && c !== undefined && c !== false));
  return el;
}

// A delete button that asks once, in place.
function deleteButton(label, onDelete) {
  let armed = null;
  const b = h('button.quiet.delete', { type: 'button', onclick: (e) => {
    e.stopPropagation();
    if (armed) { clearTimeout(armed); onDelete(); return; }
    b.textContent = 'Really delete?'; b.classList.add('armed');
    armed = setTimeout(() => { armed = null; b.textContent = label; b.classList.remove('armed'); }, 3000);
  } }, label);
  return b;
}

const clock = (s) => {
  const t = Math.max(0, s);
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(Math.floor(t % 60)).padStart(2, '0')}.${Math.floor((t * 10) % 10)}`;
};

module.exports = { h, deleteButton, clock };
