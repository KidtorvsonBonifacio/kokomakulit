(function(global){
  function ensureContainer(){
    let c = document.querySelector('.toast-container');
    if (!c){ c = document.createElement('div'); c.className = 'toast-container'; document.body.appendChild(c); }
    return c;
  }
  function showToast(message, type='info', timeout=4000){
    if (!document || !document.body) return;
    const c = ensureContainer();
    const el = document.createElement('div'); el.className = `toast ${type}`;
    const icon = document.createElement('span'); icon.className = 'icon';
    icon.textContent = type === 'error' ? '✖' : (type === 'success' ? '✔' : 'ℹ');
    const txt = document.createElement('div'); txt.className = 'txt'; txt.textContent = message;
    const closeBtn = document.createElement('span'); closeBtn.className = 'close'; closeBtn.innerHTML = '&times;';
    closeBtn.addEventListener('click', () => { hide(el); });
    el.appendChild(icon); el.appendChild(txt); el.appendChild(closeBtn);
    c.appendChild(el);
    // show animation
    requestAnimationFrame(() => el.classList.add('show'));
    // auto hide
    const t = setTimeout(() => { hide(el); }, timeout);
    el._timeout = t;
    function hide(node){ if (!node) return; clearTimeout(node._timeout); node.classList.remove('show'); setTimeout(()=>{ if (node.parentNode) node.parentNode.removeChild(node); }, 220); }
    return { dismiss: () => hide(el) };
  }
  // expose globally
  global.showToast = showToast;
})(window);
