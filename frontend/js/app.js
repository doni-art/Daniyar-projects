/* AQYL Mentor — single-page app (vanilla JS, no build step). */
(() => {
  'use strict';
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const store = {
    get: (k, d) => { try { return localStorage.getItem(k) ?? d; } catch { return d; } },
    set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } },
  };
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const S = { ai: null, lang: store.get('lang', 'ru'), name: '', user: '', theme: store.get('theme', 'light'), route: 'home' };
  const t = k => (I18N[S.lang] && I18N[S.lang][k]) ?? I18N.ru[k] ?? k;
  const locale = () => ({ ru: 'ru-RU', kk: 'kk-KZ', en: 'en-GB' }[S.lang]);

  /* ---------------- API ---------------- */
  async function api(path, { method = 'GET', body } = {}) {
    let res;
    try {
      res = await fetch('/api/' + path, {
        method, headers: { 'Content-Type': 'application/json' },
        body: body ? JSON.stringify(body) : undefined,
      });
    } catch { throw new Error(t('net_err')); }
    const data = await res.json().catch(() => ({}));
    if (res.status === 401 && S.user) location.reload();
    if (!res.ok) throw new Error(data.error || 'HTTP ' + res.status);
    return data;
  }
  const post = (p, body) => api(p, { method: 'POST', body });

  /* ---------------- helpers / FX ---------------- */
  let toastTimer;
  function toast(msg, bad) {
    const el = $('#toast'); el.textContent = msg; el.className = 'toast show' + (bad ? ' bad' : '');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('show'), 3200);
  }
  function countUp(el, to, suffix = '', dur = 900) {
    const t0 = performance.now();
    const step = now => {
      const p = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - p, 3);
      el.textContent = Math.round(to * e) + suffix;
      if (p < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }
  const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { threshold: .08 });
  function initFX(root) {
    $$('.reveal', root).forEach((el, i) => { el.style.transitionDelay = Math.min(i * 70, 420) + 'ms'; io.observe(el); });
    $$('.tilt', root).forEach(el => {
      el.addEventListener('mousemove', e => {
        const r = el.getBoundingClientRect(), x = (e.clientX - r.left) / r.width - .5, y = (e.clientY - r.top) / r.height - .5;
        el.style.transform = `perspective(800px) rotateX(${-y * 5}deg) rotateY(${x * 6}deg) translateY(-3px)`;
      });
      el.addEventListener('mouseleave', () => { el.style.transform = ''; });
    });
  }
  document.addEventListener('click', e => { // button ripple
    const b = e.target.closest('.btn'); if (!b) return;
    const r = b.getBoundingClientRect(), s = Math.max(r.width, r.height), sp = document.createElement('span');
    sp.className = 'ripple'; sp.style.cssText = `width:${s}px;height:${s}px;left:${e.clientX - r.left - s / 2}px;top:${e.clientY - r.top - s / 2}px`;
    b.appendChild(sp); setTimeout(() => sp.remove(), 600);
  });
  function confetti() {
    const c = $('#confetti'), ctx = c.getContext('2d'); c.width = innerWidth; c.height = innerHeight;
    const colors = ['#1f5fbf', '#12b5a6', '#f5a524', '#7a5cff', '#e5484d'];
    const ps = Array.from({ length: 140 }, () => ({ x: innerWidth / 2, y: innerHeight * .4, vx: (Math.random() - .5) * 16, vy: Math.random() * -14 - 4, s: 5 + Math.random() * 6, c: colors[Math.random() * 5 | 0], r: Math.random() * 6, vr: (Math.random() - .5) * .4 }));
    let f = 0;
    (function loop() {
      ctx.clearRect(0, 0, c.width, c.height);
      ps.forEach(p => { p.x += p.vx; p.y += p.vy; p.vy += .45; p.r += p.vr; ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.r); ctx.fillStyle = p.c; ctx.fillRect(-p.s / 2, -p.s / 2, p.s, p.s * .6); ctx.restore(); });
      if (++f < 150) requestAnimationFrame(loop); else ctx.clearRect(0, 0, c.width, c.height);
    })();
  }
  function md(s) {
    s = esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/`([^`]+)`/g, '<code>$1</code>');
    let out = '', list = false;
    for (const l of s.split('\n')) {
      if (/^\s*[-•]\s+/.test(l)) { if (!list) { out += '<ul>'; list = true; } out += '<li>' + l.replace(/^\s*[-•]\s+/, '') + '</li>'; }
      else { if (list) { out += '</ul>'; list = false; } if (l.trim()) out += l + '<br>'; }
    }
    return out + (list ? '</ul>' : '');
  }
  const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const addDays = n => { const d = new Date(); d.setDate(d.getDate() + n); return d; };
  const parseISO = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
  const COLORS = ['#1f5fbf', '#12b5a6', '#f5a524', '#7a5cff', '#e5484d', '#2f9e44'];

  /* ---------------- i18n / theme ---------------- */
  function applyI18n() {
    $('#avatar').title = t('profile');
    $('#avatar').setAttribute('aria-label', t('profile'));
    document.documentElement.lang = S.lang;
    $$('[data-i]:not([data-f]):not([data-k])').forEach(el => { el.textContent = t(el.dataset.i); });
    $$('[data-lang-switch]').forEach(box => {
      box.innerHTML = ['ru', 'kk', 'en'].map(l => `<button type="button" data-l="${l}" class="${l === S.lang ? 'on' : ''}">${l === 'kk' ? 'ҚАЗ' : l.toUpperCase()}</button>`).join('');
    });
    updateLoginLabels();
    buildNav(); paintAi();
  }
  function paintAi() {
    if (S.ai === null) return; const on = S.ai === 'gemini';
    $('#ai-pill').classList.toggle('off', !on); $('#ai-text').textContent = t(on ? 'ai_on' : 'ai_off');
  }
  function setTheme(th) { S.theme = th; document.documentElement.dataset.theme = th; store.set('theme', th); }
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-lang-switch] [data-l]'); if (!b) return;
    S.lang = b.dataset.l; store.set('lang', S.lang); applyI18n();
    if (!$('#shell').classList.contains('hidden')) render(S.route, true);
  });

  /* ---------------- login flow ---------------- */
  let email = '', registering = false, recovering = false;
  function showLoginStep(step) { $('#form-login').classList.toggle('hidden', step !== 1); $('#form-otp').classList.toggle('hidden', step !== 2); }
  function buildOtp() {
    const box = $('#otp'); box.innerHTML = '';
    for (let i = 0; i < 6; i++) {
      const inp = document.createElement('input'); inp.inputMode = 'numeric'; inp.maxLength = 1; inp.autocomplete = i ? 'off' : 'one-time-code';
      inp.addEventListener('input', () => { inp.value = inp.value.replace(/\D/g, ''); if (inp.value && inp.nextElementSibling) inp.nextElementSibling.focus(); });
      inp.addEventListener('keydown', e => { if (e.key === 'Backspace' && !inp.value && inp.previousElementSibling) inp.previousElementSibling.focus(); });
      inp.addEventListener('paste', e => {
        const d = (e.clipboardData.getData('text') || '').replace(/\D/g, '').slice(0, 6); if (!d) return; e.preventDefault();
        $$('input', box).forEach((x, k) => { x.value = d[k] || ''; });
      });
      box.appendChild(inp);
    }
  }
  function signedIn(account) {
    S.name = account.name;
    S.user = account.id;
    enterApp();
  }

  async function submitAuth(action, payload, onSuccess) {
    const form = $('#form-login').classList.contains('hidden') ? $('#form-otp') : $('#form-login');
    const error = $('.err', form);
    error.textContent = '';
    const controls = $$('button, input', form);
    controls.forEach(el => el.disabled = true);
    try {
      const result = await post('auth/' + action, payload);
      onSuccess(result);
    } catch (err) {
      error.textContent = t(err.message) || t('unavailable');
    } finally {
      controls.forEach(el => el.disabled = false);
    }
  }

  function updateLoginLabels() {
    $('#form-login h2').textContent = t(registering ? 'register' : 'login_title');
    $('#submit-login').textContent = t(registering ? 'register' : 'enter');
    $('#switch-login').textContent = t(registering ? 'enter' : 'register');
    $('#forgot').classList.toggle('hidden', registering);
    $('#password-hint').classList.toggle('hidden', !registering);
    $('#inp-pass').autocomplete = registering ? 'new-password' : 'current-password';
    $('#inp-pass').minLength = registering ? 8 : 1;
  }

  function resetLogin(mode) {
    registering = mode;
    recovering = false;
    $('#reset-pass').value = '';
    $('#inp-pass').value = '';
    $('#login-err').textContent = '';
    updateLoginLabels();
    showLoginStep(1);
  }

  function openCode() {
    $('#inp-pass').value = '';
    $('#new-password').classList.toggle('hidden', !recovering);
    $('#reset-pass').value = '';
    buildOtp();
    showLoginStep(2);
    $('#destination').textContent = email;
    $('#otp-err').textContent = '';
    $('#otp input').focus();
  }

  function initLogin() {
    $('#switch-login').onclick = () => resetLogin(!registering);
    $('#forgot').onclick = () => {
      const input = $('#inp-login');
      if (!input.reportValidity()) return;
      email = input.value.trim();
      submitAuth('recover', { email }, () => {
        recovering = true;
        openCode();
      });
    };
    $('#resume-code').onclick = () => {
      const input = $('#inp-login');
      if (!input.reportValidity()) return;
      email = input.value.trim();
      openCode();
    };
    $('#form-login').onsubmit = e => {
      e.preventDefault();
      email = $('#inp-login').value.trim();
      const password = $('#inp-pass').value;
      if (registering) {
        submitAuth('signup', { email, password }, openCode);
      } else {
        submitAuth('login', { email, password }, account => {
          $('#inp-pass').value = '';
          signedIn(account);
        });
      }
    };
    $('#form-otp').onsubmit = e => {
      e.preventDefault();
      const code = $$('#otp input').map(i => i.value).join('');
      if (code.length !== 6) {
        $('#otp-err').textContent = t('invalid');
        return;
      }
      const payload = { email, code };
      if (recovering) payload.password = $('#reset-pass').value;
      const message = recovering ? 'reset_ok' : 'verified';
      submitAuth(recovering ? 'reset' : 'verify', payload, () => {
        resetLogin(false);
        toast(t(message));
        $('#inp-pass').focus();
      });
    };
    $('#resend').onclick = () => submitAuth(recovering ? 'recover' : 'resend', { email }, () => {
      openCode();
      toast(t('sent'));
    });
    $('#back').onclick = () => resetLogin(false);
  }

  /* ---------------- shell / router ---------------- */
  const NAV = [['home', 'i-home', 'nav_home'], ['tutor', 'i-chat', 'nav_tutor'], ['quiz', 'i-quiz', 'nav_quiz'], ['plan', 'i-cal', 'nav_plan'], ['gpa', 'i-gpa', 'nav_gpa'], ['history', 'i-hist', 'nav_hist']];
  function buildNav() {
    $('#nav').innerHTML = NAV.map(([r, ic, k]) => `<a href="#/${r}" data-r="${r}" class="${r === S.route ? 'on' : ''}"><svg><use href="#${ic}"/></svg><span>${t(k)}</span></a>`).join('');
  }
  function enterApp() {
    $('#login').classList.add('hidden'); $('#shell').classList.remove('hidden');
    busy = true;
    paintAvatar();
    api('avatar').then(data => {
      if (typeof data.photo === 'string' && data.photo.startsWith('data:image/jpeg;base64,')) photo = data.photo;
    }).catch(() => photoFailed = true).finally(() => {
      busy = false;
      paintAvatar();
    });
    api('health').then(h => { S.ai = h.ai; paintAi(); }).catch(() => { $('#ai-text').textContent = t('net_err'); });
    if (!location.hash.startsWith('#/')) location.hash = '#/home'; else route();
  }
  function showLogin() {
    $('#shell').classList.add('hidden'); $('#login').classList.remove('hidden'); showLoginStep(1);
    $('#inp-login').value = '';
  }
  function route() {
    const r = (location.hash.match(/^#\/(\w+)/) || [])[1];
    if (!S.user) return showLogin();
    render(VIEWS[r] ? r : 'home');
  }
  let renderToken = 0;
  async function render(name, instant) {
    const my = ++renderToken;
    S.route = name; $$('#nav a').forEach(a => a.classList.toggle('on', a.dataset.r === name));
    const previous = $('#view');
    if (!instant) { previous.classList.add('leaving'); await sleep(170); }
    if (my !== renderToken) return;
    const v = document.createElement('div');
    v.id = 'view';
    previous.replaceWith(v);
    window.scrollTo({ top: 0 });
    let saved = {};
    if (name === 'plan' || name === 'gpa') {
      try {
        saved = await api(name);
      } catch {
        if (my === renderToken) v.textContent = t('load_error');
        return;
      }
      if (my !== renderToken) return;
    }
    await VIEWS[name](v, saved);
    if (my !== renderToken) return;
    initFX(v); v.classList.add('entering');
  }
  const head = (h, p) => `<div class="page-head"><h1>${h}</h1><p>${p}</p></div>`;

  /* ---------------- views ---------------- */
  const ORBIT = `<svg viewBox="0 0 300 220" aria-hidden="true">
    <g fill="none" stroke="rgba(255,255,255,.35)" stroke-dasharray="3 6"><circle cx="150" cy="110" r="56"/><circle cx="150" cy="110" r="96"/></g>
    <g class="floaty"><circle cx="150" cy="110" r="34" fill="#fff"/><path d="M135 126l15-34 15 34M141 115h18" stroke="#1f5fbf" stroke-width="6" fill="none" stroke-linecap="round" stroke-linejoin="round"/></g>
    <g class="orbit"><g transform="translate(206 110)"><g class="counter"><rect x="-17" y="-17" width="34" height="34" rx="10" fill="#fff"/><path d="M-8-6h16M-8 0h16M-8 6h10" stroke="#12b5a6" stroke-width="3" stroke-linecap="round"/></g></g>
      <g transform="translate(94 110)"><g class="counter"><rect x="-17" y="-17" width="34" height="34" rx="10" fill="#fff"/><path d="M-5-7l-6 7 6 7M5-7l6 7-6 7" stroke="#7a5cff" stroke-width="3" fill="none" stroke-linecap="round" stroke-linejoin="round"/></g></g></g>
    <g class="orbit rev"><g transform="translate(150 14)"><g class="counter"><rect x="-17" y="-17" width="34" height="34" rx="10" fill="#fff"/><path d="M-9 4a6 6 0 0 1 1-11 8 8 0 0 1 15 2 5 5 0 0 1-1 9z" fill="#1f8fe5"/></g></g>
      <g transform="translate(150 206)"><g class="counter"><rect x="-17" y="-17" width="34" height="34" rx="10" fill="#fff"/><path d="M-8 8h16l-4-9v-9h-8v9z" fill="#f5a524"/></g></g></g></svg>`;

  const SCALE = [[95, 'A', 4.0], [90, 'A-', 3.67], [85, 'B+', 3.33], [80, 'B', 3.0], [75, 'B-', 2.67], [70, 'C+', 2.33], [65, 'C', 2.0], [60, 'C-', 1.67], [55, 'D+', 1.33], [50, 'D', 1.0], [0, 'F', 0]];
  const grade = s => SCALE.find(r => s >= r[0]);
  let photo = '', busy = false, photoFailed = false;
  function paintAvatar() {
    for (const el of $$('#avatar, #portrait')) {
      el.textContent = Array.from(S.name || '?')[0].toUpperCase();
      if (photo) {
        const img = new Image();
        img.alt = '';
        img.src = photo;
        el.replaceChildren(img);
      }
    }
    if ($('#resetPhoto')) {
      $('#resetPhoto').hidden = !photo;
      $$('#identity button').forEach(b => b.disabled = busy);
      $('#photoInfo').textContent = busy ? '…' : photoFailed ? t('load_error') : 'JPG · PNG · WebP';
    }
  }
  const themes = ['space','almaty','astana','aurora','ocean','dunes'];
  function scenery(key) {
    const i = themes.indexOf(key);
    if (i < 0) return '';
    const stars = Array.from({length:47},(_,j)=>`<circle cx="${(j*137)%600}" cy="${(j*j*23)%178}" r="${j%3*.45+.4}" fill="white"/>`).join('');
    const city = Array.from({length:22},(_,j)=>`<rect x="${j*29}" y="${105+j*j*7%55}" width="24" height="100" fill="#152658" stroke="#4678ae"/>`).join('');
    const shapes = [
      stars+'<circle cx="466" cy="90" r="51" fill="#938afe"/><path d="M440 46Q518 100 434 130A51 51 0 0 0 494 47Z" fill="#5747bc"/><ellipse cx="466" cy="90" rx="109" ry="15" stroke="#f6edff" stroke-width="4" fill="none" transform="rotate(-22 466 90)"/>',
      '<circle cx="477" cy="66" r="35" fill="#ffe7b4"/><path fill="#608ac0" d="M0 170L205 74 311 120 417 23 512 116 570 75 600 94V220H0Z"/><path fill="#eefaff" d="M355 80L417 23 472 77 427 58 417 82 398 61Z"/><path fill="#174375" d="M0 193L199 104 393 166 551 110 600 140V220H0Z"/>',
      stars+city+'<path d="M450 186Q466 116 429 69L469 100 509 69Q473 116 489 186" fill="#86cbe5" stroke="white" stroke-width="3"/><circle cx="469" cy="69" r="26" fill="#ffcd63"/><path d="M0 181H600V220H0Z" fill="#265098"/><path stroke="#ffde91" stroke-width="3" d="M427 186h85m-66 7h49m-40 8h30"/>',
      stars+'<path d="M-30 43Q202 226 361 91T635 90" stroke="#62ffdc" stroke-width="47" opacity=".67" fill="none" style="filter:blur(18px)"/><path d="M0 220L366 164 408 178 540 135 600 170V220" fill="#12163f"/>',
      '<circle cx="476" cy="69" r="31" fill="#fff3bf"/>'+['#37c7d1','#078aa9','#145987','#102f68'].map((c,j)=>`<path fill="${c}" transform="translate(0 ${j*23})" d="M0 107 Q80 70 160 110T326 114T483 105T650 108V230H0Z"/>`).join(''),
      '<circle cx="475" cy="71" r="36" fill="#fff3b8"/><path fill="#dd8547" d="M0 173Q147 22 364 125Q462 82 600 105V220H0Z"/><path fill="#b64c39" d="M0 137Q282 222 600 75V220H0Z"/><path fill="#713046" d="M0 205Q310 74 600 201V220H0Z"/>'
    ];
    return `<svg class="scene ${key}" aria-hidden="true" viewBox="0 0 600 220" preserveAspectRatio="xMaxYMid slice">${shapes[i]}</svg>`;
  }
  function accountMarkup() {
    return `<section class="card controls">
      <div class="actions"><button type="button" data-panel="rename">${t('editName')}</button>
      <button type="button" data-panel="covers">${t('covers')}</button>
      <button type="button" data-panel="passwords">${t('passEdit')}</button>
      <button type="button" id="signOut">${t('signOut')}</button></div>
      <form hidden id="rename"><label>${t('studentName')}<input class="input" autocomplete="nickname" required maxlength="50" value="${esc(S.name)}"></label><button class="btn">${t('commit')}</button></form>
      <div hidden id="covers"><div class="swatches">${themes.map((key,i)=>`<button data-cover="${key}">${scenery(key)}<span>${t('skies')[i]}</span></button>`).join('')}</div>
      <input type="file" hidden id="myCover" accept="image/jpeg,image/png,image/webp"><button id="chooseCover">${t('personal')}</button> <small>JPG · PNG · WebP ≤ 10 MB</small></div>
      <form hidden id="passwords">${['previous','nextPass','repeatPass'].map((k,i)=>`<label>${t(k)}<input class="input" type="password" required minlength="${i?8:1}" maxlength="1024" autocomplete="${i?'new':'current'}-password"></label>`).join('')}
      <button class="btn">${t('commit')}</button><small>${t('relogin')}</small></form>
      <div id="accountInfo" role="status"></div></section>`;
  }
  function bindAccount(v) {
    const info = $('#accountInfo',v), art = $('#art',v);
    let pending = true;
    function paint(key) {
      art.innerHTML = scenery(key);
      if (typeof key === 'string' && key.startsWith('data:image/jpeg;base64,')) {
        const img = new Image();
        img.alt = ''; img.src = key; art.replaceChildren(img);
      }
      $$('[data-cover]',v).forEach(b => b.setAttribute('aria-pressed',String(b.dataset.cover === key)));
    }
    async function cover(value) {
      pending = true;
      $$('#covers button',v).forEach(b=>b.disabled=true);
      try {
        if (value) {
          const key = typeof value === 'string' ? value : await encodeImage(value,1200,480);
          await post('cover',{photo:key});
          paint(key); info.textContent=t('done');
        } else paint((await api('cover')).photo || 'aurora');
      } catch(e) { info.textContent = e.message === 'image' ? t('badPhoto') : t('load_error'); }
      finally { pending=false; $$('#covers button',v).forEach(b=>b.disabled=false); }
    }
    paint('aurora'); cover();
    $$('[data-cover]',v).forEach(b=>b.onclick=()=>cover(b.dataset.cover));
    const file = $('#myCover',v);
    $('#chooseCover',v).onclick=()=>file.click();
    file.onchange=()=>{ if (!pending && file.files[0]) cover(file.files[0]); file.value=''; };
    const toggles = $$('[data-panel]',v);
    for (const b of toggles) {
      b.setAttribute('aria-expanded','false');
      b.setAttribute('aria-controls',b.dataset.panel);
      b.onclick=()=>{
        info.textContent='';
        for (const other of toggles) {
          const panel=$('#'+other.dataset.panel,v);
          panel.hidden = other!==b || !panel.hidden;
          other.setAttribute('aria-expanded',String(!panel.hidden));
          if (panel.hidden && panel.id==='passwords') panel.reset();
        }
      };
    }
    $('#signOut',v).onclick=()=>$('#logout').click();
    for (const form of $$('.controls form',v)) form.onsubmit=async e=>{
      e.preventDefault();
      const btn=$('button',form), [a,b,c]=$$('input',form).map(el=>el.value);
      btn.disabled=true; info.textContent='';
      try {
        if (form.id==='rename') {
          const result=await post('auth/name',{name:a.trim()});
          S.name=result.name;
          if ($('#identity h1')) $('#identity h1').textContent=S.name;
          if ($('#rename input')) $('#rename input').value=S.name;
          paintAvatar(); info.textContent=t('done');
        } else {
          if (b!==c) throw Error('passMismatch');
          await post('auth/password',{current:a,password:b});
          form.reset(); location.replace(location.pathname);
        }
      } catch(err) {
        const k=err.message==='credentials'?'wrongOld':err.message;
        info.textContent=Object.hasOwn(I18N.ru,k)?t(k):t('net_err');
      } finally { btn.disabled=false; }
    };
  }

  async function encodeImage(file,w,h) {
    if (!/^image\/(jpeg|png|webp)$/.test(file.type) || file.size > 10485760) throw Error('image');
    const img = await createImageBitmap(file).catch(()=>{ throw Error('image'); });
    try {
      const canvas=document.createElement('canvas');
      canvas.width=w; canvas.height=h;
      const ctx=canvas.getContext('2d'), scale=Math.max(w/img.width,h/img.height);
      ctx.fillStyle='#fff'; ctx.fillRect(0,0,w,h);
      ctx.drawImage(img,(w-img.width*scale)/2,(h-img.height*scale)/2,img.width*scale,img.height*scale);
      return canvas.toDataURL('image/jpeg',.83);
    } finally { img.close(); }
  }
  async function changePhoto(file) {
    if (busy) return;
    busy = true;
    paintAvatar();
    let next = '';
    try {
      if (file) next = await encodeImage(file,320,320);
      await post('avatar', {photo:next});
      photo = next;
      photoFailed = false;
      toast(t('photoSaved'));
    } catch {
      toast(t(next || !file ? 'net_err' : 'badPhoto'), true);
    } finally {
      busy = false;
      paintAvatar();
    }
  }
  function weighted(rows) {
    const tc = rows.reduce((a, r) => a + (+r.c || 0), 0);
    const g = tc ? rows.reduce((a,r) => a + grade(Math.max(0,Math.min(100,+r.s || 0)))[2] * (+r.c || 0),0) / tc : 0;
    return {tc,g};
  }
  async function profile(v) {
    v.innerHTML = `<section class="student">
      <div id="identity"><div id="art"></div>
        <div class="avatar" id="portrait"></div>
        <div><small>${t('profile')}</small><h1>${esc(S.name)}</h1>
        <input hidden id="photoFile" type="file" accept="image/jpeg,image/png,image/webp">
        <button id="uploadPhoto">${t('photo')}</button>
        <button id="resetPhoto">${t('resetPhoto')}</button>
        <small id="photoInfo" aria-live="polite"></small></div>
      </div>
      <a href="#/gpa" class="card" id="academic"><span class="skeleton"></span></a>
    </section>
    ${accountMarkup()}<section class="card recent"><div class="recentHead"><h2>${t('recent')}</h2><a href="#/history">${t('nav_hist')} ↗</a></div>
    <div id="events"><div class="skeleton"></div></div></section>`;
    paintAvatar();
    bindAccount(v);
    const input = $('#photoFile',v);
    $('#uploadPhoto',v).onclick = () => input.click();
    input.onchange = () => {
      if (input.files[0]) changePhoto(input.files[0]);
      input.value = '';
    };
    $('#resetPhoto',v).onclick = () => changePhoto(null);
    const academic = $('#academic',v), events = $('#events',v);
    await Promise.all([
      api('gpa').then(data => {
        const {tc,g} = weighted(data.rows || []);
        academic.innerHTML = `<div class="dial" style="--arc:${g*90}deg"><b>${tc ? g.toFixed(2) : '—'}<small>/ 4.00</small></b></div>
        <div><strong>${t('gpa_your')}</strong><p>${tc ? t('gpa_target')+' · '+Number(data.target).toFixed(2) : t('noGpa')}</p>
        <span>${t('nav_gpa')} ↗</span></div>`;
      }).catch(() => academic.textContent = t('load_error')),
      api('history').then(h => {
        const items = [
          ...h.messages.filter(m=>m.role==='user').map(m=>[m.ts,'chat',m.text,'i-chat']),
          ...h.results.map(r=>[r.ts,'quiz',r.topic,'i-quiz',Number(r.score)+'/'+Number(r.total)]),
          ...h.notes.map(n=>[n.ts,'notes',n.object_id.split('/').pop(),'i-hist'])
        ].sort((a,b)=>new Date(b[0])-new Date(a[0]));
        events.innerHTML = items.slice(0,5).map(([ts,type,title,icon,score]) =>
          `<a class="activity" href="#/history/${type}"><svg width="22" height="22"><use href="#${icon}"/></svg>
          <div><small>${t('h_'+type)} · ${new Date(ts).toLocaleString(locale(),{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'})}</small>
          <b>${esc(title)}</b></div><strong>${score || '›'}</strong></a>`).join('') || `<p>${t('noActivity')}</p>`;
      }).catch(() => events.textContent = t('load_error'))
    ]);
  }

  const VIEWS = {
    profile,
    async home(v) {
      const tip = t('tips')[new Date().getDate() % t('tips').length];
      const quick = [['tutor', 'i-chat', 'q_tutor'], ['quiz', 'i-quiz', 'q_quiz'], ['plan', 'i-cal', 'q_plan'], ['gpa', 'i-gpa', 'q_gpa']];
      v.innerHTML = head(`${t('hello')}, ${esc(S.name)} 👋`, t('home_sub')) + `
      <div class="banner reveal"><div><h1>${t('banner_t')}</h1><p>${t('banner_p')}</p><a class="btn" href="#/tutor">${t('banner_btn')} →</a></div>${ORBIT}</div>
      <div class="grid g4">${[['🔥', 'st_streak', '#fff1e0'], ['✅', 'st_quiz', '#e3f8f5'], ['🎯', 'st_avg', '#ece8ff'], ['💬', 'st_q', '#e8f0fd']].map(([ic, k, bg], i) =>
        `<div class="card stat tilt reveal"><div class="ic" style="background:${bg}">${ic}</div><div><b data-n="${i}">0</b><span>${t(k)}</span></div></div>`).join('')}</div>
      <div class="grid g2" style="margin-top:18px">
        <div class="card reveal"><h3>${t('week_t')}</h3><div class="chart" id="chart"></div></div>
        <div class="card reveal"><h3>${t('quick_t')}</h3>${quick.map(([r, ic, k]) => `<a class="quick tilt" href="#/${r}" style="padding:8px 0"><div class="ic"><svg width="26" height="26"><use href="#${ic}"/></svg></div><div><b>${t(k)}</b><span>${t(k.replace('q_', 'q_') + '_d')}</span></div></a>`).join('')}</div>
      </div>
      <div class="card reveal" style="margin-top:18px;display:flex;gap:16px;align-items:center"><div style="font-size:30px">💡</div><div><h3 style="margin:0 0 2px">${t('tip_t')}</h3><span style="color:var(--muted)">${esc(tip)}</span></div></div>`;
      const days = ['', '', '', '', '', '', ''].map((_, i) => addDays(i - 6).toLocaleDateString(locale(), { weekday: 'short' }));
      $('#chart', v).innerHTML = days.map(d => `<div class="bar"><i data-h="0"></i><span>${d}</span></div>`).join('');
      let s = { streak: 0, quizzes: 0, avg: 0, questions: 0, week: [0, 0, 0, 0, 0, 0, 0] };
      try { s = await api('stats'); } catch (e) { toast(e.message, true); }
      const vals = [s.streak, s.quizzes, s.avg, s.questions], sfx = ['', '', '%', ''];
      $$('[data-n]', v).forEach((el, i) => countUp(el, vals[i], sfx[i]));
      const mx = Math.max(1, ...s.week);
      setTimeout(() => $$('.chart i', v).forEach((el, i) => { el.style.height = Math.max(4, s.week[i] / mx * 100) + '%'; el.title = s.week[i]; }), 120);
    },

    async tutor(v) {
      v.innerHTML = head(t('tutor_t'), t('tutor_sub')) + `<div class="card chat reveal"><div class="msgs" id="msgs"></div>
        <div class="chips">${[1, 2, 3, 4, 5].map(i => `<button type="button" class="chip" data-q="${esc(t('sug' + i))}">${esc(t('sug' + i))}</button>`).join('')}</div>
        <form class="composer" id="cf"><input class="input" id="ci" maxlength="2000" autocomplete="off" placeholder="${esc(t('tutor_ph'))}"><button class="btn">${t('send')}</button></form></div>`;
      const box = $('#msgs', v), hist = [];
      const add = (role, text, src) => {
        const d = document.createElement('div'); d.className = 'msg ' + (role === 'user' ? 'user' : 'bot');
        d.innerHTML = (role === 'user' ? esc(text) : md(text)) + (src ? `<div class="src">${src === 'gemini' ? '✦ Gemini' : '◌ offline'}</div>` : '');
        box.appendChild(d); box.scrollTop = box.scrollHeight; return d;
      };
      const emptyState = () => { box.innerHTML = `<div class="empty"><svg viewBox="0 0 200 130"><rect x="20" y="14" width="110" height="50" rx="16" fill="#e8f0fd"/><path d="M40 64l-6 16 22-16z" fill="#e8f0fd"/><rect x="36" y="30" width="78" height="7" rx="3.5" fill="#9bbbed"/><rect x="36" y="44" width="50" height="7" rx="3.5" fill="#c4d8f6"/><rect x="80" y="76" width="100" height="40" rx="14" fill="#1f5fbf"/><rect x="94" y="90" width="70" height="7" rx="3.5" fill="#cfe0ff"/><circle cx="168" cy="22" r="10" fill="#12b5a6"><animate attributeName="r" values="10;13;10" dur="2.4s" repeatCount="indefinite"/></circle></svg><p>${t('tutor_empty')}</p></div>`; };
      try {
        const h = await api('history'); const last = h.messages.slice(-12);
        if (last.length) { last.forEach(m => { add(m.role, m.text); hist.push(m); }); } else emptyState();
      } catch { emptyState(); }
      const ask = async text => {
        text = text.trim(); if (!text) return;
        if ($('.empty', box)) box.innerHTML = '';
        add('user', text);
        const typing = document.createElement('div'); typing.className = 'msg bot'; typing.innerHTML = '<span class="typing"><i></i><i></i><i></i></span>'; box.appendChild(typing); box.scrollTop = box.scrollHeight;
        $('#ci', v).disabled = true;
        try {
          const r = await post('chat', { message: text, lang: S.lang, history: hist.slice(-8).map(m => ({ role: m.role, text: m.text })) });
          typing.remove(); add('assistant', r.answer, r.source); hist.push({ role: 'user', text }, { role: 'assistant', text: r.answer });
        } catch (e) { typing.remove(); toast(e.message, true); add('assistant', '⚠ ' + e.message); }
        $('#ci', v).disabled = false; $('#ci', v).focus();
      };
      $('#cf', v).onsubmit = e => { e.preventDefault(); const i = $('#ci', v), x = i.value; i.value = ''; ask(x); };
      $$('.chip', v).forEach(c => c.onclick = () => ask(c.dataset.q));
    },

    async quiz(v) {
      const SAMPLE = {
        en: 'An operating system manages the hardware resources of a computer and provides services for programs. The scheduler decides which process receives the processor at a given moment. Virtual memory allows programs to use more memory than is physically installed in the machine. The file system organises data on a disk as directories and files. Interrupts notify the processor about events coming from input and output devices and must be handled quickly.',
        ru: 'Операционная система управляет ресурсами компьютера и предоставляет интерфейс для программ. Планировщик процессов выбирает, какой процесс получит процессор в данный момент времени. Виртуальная память позволяет программам использовать больше памяти, чем физически установлено. Файловая система организует хранение данных на диске в виде каталогов и файлов. Прерывания сообщают процессору о событиях от устройств ввода-вывода и требуют быстрой обработки.',
      };
      v.innerHTML = head(t('quiz_t'), t('quiz_sub')) + `<div id="qbox"></div>`;
      const box = $('#qbox', v);
      const form = () => {
        box.innerHTML = `<div class="card reveal in"><textarea id="qt" placeholder="${esc(t('quiz_ph'))}" maxlength="12000"></textarea>
          <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center;margin-top:14px">
            <button type="button" class="btn ghost sm" id="qs">${t('quiz_sample')}</button>
            <label class="btn ghost sm" style="cursor:pointer">${t('quiz_file')}<input type="file" id="qf" accept=".txt,.md,.pdf,.docx,.pptx" hidden></label>
            <span style="flex:1"></span><label style="color:var(--muted);font-size:13px">${t('quiz_count')}
            <select id="qn" style="width:auto;display:inline-block;padding:6px 10px">${Array.from({length:28}, (_, i) => `<option${i === 2 ? ' selected' : ''}>${i + 3}</option>`).join('')}</select></label>
            <button type="button" class="btn" id="qg">${t('quiz_go')}</button></div></div>`;
        $('#qs', box).onclick = () => { $('#qt', box).value = SAMPLE[S.lang === 'en' ? 'en' : 'ru']; };
        $('#qf', box).onchange = async e => {
          const f = e.target.files[0]; if (!f) return;
          const ta = $('#qt', box), ext = f.name.split('.').pop().toLowerCase();
          if (!['txt', 'md', 'pdf', 'docx', 'pptx'].includes(ext)) { toast(t('file_bad'), true); e.target.value = ''; return; }
          if (f.size > 2e6) { toast(t('file_big'), true); e.target.value = ''; return; }
          const generate = $('#qg', box);
          ta.value = t('file_reading');
          ta.disabled = generate.disabled = e.target.disabled = true;
          try {
            const data = await new Promise((resolve, reject) => {
              const reader = new FileReader();
              reader.onload = () => resolve(reader.result.split(',')[1]);
              reader.onerror = () => reject(reader.error);
              reader.readAsDataURL(f);
            });
            const result = await post('extract', { filename: f.name, data });
            ta.value = result.text;
            if (result.truncated) toast(t('file_trunc'));
          } catch (error) {
            ta.value = '';
            toast(error.message, true);
          } finally {
            ta.disabled = generate.disabled = e.target.disabled = false;
            e.target.value = '';
          }
        };
        $('#qg', box).onclick = async () => {
          const b = $('#qg', box), text = $('#qt', box).value;
          b.disabled = true; b.textContent = t('quiz_loading');
          try {
            const count = +$('#qn', box).value;
            const r = await post('quiz', { text, count, lang: S.lang });
            if (r.questions.length < count) toast(t('quiz_partial').replace('{n}', r.questions.length).replace('{total}', count));
            play(r.questions, text.split(/[.\n]/)[0].slice(0, 60), r.source);
          }
          catch (e) { toast(e.message, true); b.disabled = false; b.textContent = t('quiz_go'); }
        };
      };
      const play = (qs, topic, source) => {
        let i = 0, score = 0;
        const show = () => {
          const q = qs[i];
          box.innerHTML = `<div class="card"><div class="progress"><i style="width:${i / qs.length * 100}%"></i></div>
            <div style="color:var(--muted);font-size:13px;margin-bottom:6px">${i + 1} / ${qs.length} · ${source === 'gemini' ? '✦ Gemini' : '◌ offline'}</div>
            <div class="q-title">${esc(q.question)}</div>
            ${q.options.map((o, k) => `<button class="opt" data-k="${k}"><b>${'ABCD'[k]}</b>${esc(o)}</button>`).join('')}<div id="fb"></div></div>`;
          requestAnimationFrame(() => $('.progress i', box).style.width = (i + .01) / qs.length * 100 + '%');
          $$('.opt', box).forEach(btn => btn.onclick = () => {
            const k = +btn.dataset.k; $$('.opt', box).forEach(o => o.classList.add('lock'));
            $$('.opt', box)[q.answer].classList.add('ok'); if (k !== q.answer) btn.classList.add('bad'); else score++;
            $('#fb', box).innerHTML = `${q.explain ? `<div class="explain"><b>${k === q.answer ? t('correct') : t('wrong')}</b> ${esc(q.explain)}</div>` : ''}<button class="btn" id="nx">${i + 1 === qs.length ? t('finish') : t('next')}</button>`;
            $('#nx', box).onclick = () => { if (++i < qs.length) show(); else done(); };
          });
        };
        const done = async () => {
          const pct = Math.round(score / qs.length * 100), C = 2 * Math.PI * 70;
          box.innerHTML = `<div class="card" style="text-align:center"><svg class="ring" viewBox="0 0 170 170"><circle cx="85" cy="85" r="70" fill="none" stroke="var(--line)" stroke-width="14"/>
            <circle class="fg" cx="85" cy="85" r="70" fill="none" stroke="${pct >= 70 ? '#12b5a6' : pct >= 40 ? '#f5a524' : '#e5484d'}" stroke-width="14" stroke-linecap="round" transform="rotate(-90 85 85)" stroke-dasharray="${C}" stroke-dashoffset="${C}"/>
            <text x="85" y="95" text-anchor="middle" font-size="36" font-weight="800" fill="currentColor">${pct}%</text></svg>
            <h2>${t('result')}: ${score} ${t('of')} ${qs.length}</h2><div style="margin-top:18px;display:flex;gap:10px;justify-content:center"><button class="btn" id="ag">${t('again')}</button><button class="btn ghost" id="nw">${t('quiz_go')}</button></div></div>`;
          requestAnimationFrame(() => requestAnimationFrame(() => $('.fg', box).style.strokeDashoffset = C * (1 - pct / 100)));
          if (pct >= 70) confetti();
          $('#ag', box).onclick = () => play(qs, topic, source); $('#nw', box).onclick = form;
          try { await post('result', { topic, score, total: qs.length }); } catch (error) { toast(error.message, true); }
        };
        show();
      };
      form();
    },

    async plan(v, saved) {
      let exams = [{ name: { ru: 'Операционные системы', kk: 'Операциялық жүйелер', en: 'Operating Systems' }[S.lang], date: iso(addDays(12)), diff: 4 },
                   { name: { ru: 'Базы данных', kk: 'Деректер қорлары', en: 'Databases' }[S.lang], date: iso(addDays(19)), diff: 3 }];
      let hours = Number(saved.hours) || 4, last = saved.plan;
      if (saved.exams) {
        exams = saved.exams.map(e => ({ name: e.name, date: e.date, diff: Number(e.difficulty) }));
      }
      v.innerHTML = head(t('plan_t'), t('plan_sub')) + `<div class="card"><div id="rows"></div>
        <div style="display:flex;gap:12px;flex-wrap:wrap;align-items:center;margin-top:8px"><button class="btn ghost sm" id="ae">${t('add_exam')}</button><span style="flex:1"></span>
        <label style="color:var(--muted);font-size:13px">${t('hours_day')}: <b id="hv" style="color:var(--ink)">${hours}</b> <input type="range" id="hr" min="1" max="10" step=".5" value="${hours}" style="vertical-align:middle"></label>
        <button class="btn" id="go">${t('plan_go')}</button></div></div><div id="out"></div>`;
      const rows = () => {
        $('#rows', v).innerHTML = `<div class="exam-row" style="font-size:12px;color:var(--muted);font-weight:600"><span>${t('exam_name')}</span><span>${t('exam_date')}</span><span>${t('exam_diff')}</span><span></span></div>` +
          exams.map((e, i) => `<div class="exam-row"><label><span>${t('exam_name')}</span><input class="input" data-f="name" data-i="${i}" value="${esc(e.name)}" maxlength="60"></label><label><span>${t('exam_date')}</span><input class="input" type="date" data-f="date" data-i="${i}" value="${esc(e.date)}"></label>
          <label><span>${t('exam_diff')}</span><select data-f="diff" data-i="${i}">${[1, 2, 3, 4, 5].map(n => `<option ${n === e.diff ? 'selected' : ''}>${n}</option>`).join('')}</select></label><button class="x" data-del="${i}" aria-label="remove">✕</button></div>`).join('');
        $$('[data-f]', v).forEach(el => el.oninput = () => { exams[+el.dataset.i][el.dataset.f] = el.dataset.f === 'diff' ? +el.value : el.value; });
        $$('[data-del]', v).forEach(b => b.onclick = () => { exams.splice(+b.dataset.del, 1); rows(); });
      };
      rows();
      $('#ae', v).onclick = () => { if (exams.length < 12) { exams.push({ name: '', date: iso(addDays(21 + exams.length * 3)), diff: 3 }); rows(); } };
      $('#hr', v).oninput = e => { hours = +e.target.value; $('#hv', v).textContent = hours; };
      $('#go', v).onclick = async () => {
        const b = $('#go', v); b.disabled = true;
        try { last = await post('plan', { exams: exams.map(e => ({ name: e.name || '—', date: e.date, difficulty: e.diff })), hours }); draw(last); }
        catch (e) { toast(e.message, true); }
        b.disabled = false;
      };
      const draw = (p, scroll = true) => {
        const names = Object.keys(p.totals), col = n => COLORS[names.indexOf(n) % COLORS.length], mx = Math.max(...Object.values(p.totals));
        $('#out', v).innerHTML = `<div class="card" style="margin-top:18px"><div class="row-between"><h3>${t('plan_total')}</h3><button class="btn ghost sm" id="ics">${t('ics')}</button></div>
          ${names.map(n => `<div class="tot"><span style="width:170px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(n)}</span><div class="bar"><i style="background:${col(n)}" data-w="${p.totals[n] / mx * 100}"></i></div><b>${Number(p.totals[n])} h</b></div>`).join('')}
          <div class="days">${p.days.map((d, i) => `<div class="day ${d.exam.length ? 'exam' : ''}" style="animation-delay:${Math.min(i * 25, 600)}ms"><h4>${parseISO(d.date).toLocaleDateString(locale(), { weekday: 'short', day: 'numeric', month: 'short' })}</h4>
            ${d.blocks.map(b => `<div class="pill" style="background:${col(b.subject)}"><span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(b.subject)}</span><span>${Number(b.hours)}h</span></div>`).join('')}
            ${d.exam.length ? `<div style="font-size:12px;color:var(--rose);font-weight:700;margin-top:6px">⚑ ${t('exam_tomorrow')}</div>` : ''}</div>`).join('')}</div></div>`;
        setTimeout(() => $$('.tot i', v).forEach(el => el.style.width = el.dataset.w + '%'), 80);
        $('#ics', v).onclick = () => downloadICS(p);
        if (scroll) $('#out', v).scrollIntoView({ behavior: 'smooth', block: 'start' });
      };
      if (last) draw(last, false);
    },

    async gpa(v, saved) {
      const N = { ru: ['Операционные системы', 'Базы данных', 'Алгоритмы', 'Веб-разработка', 'Английский язык'], kk: ['Операциялық жүйелер', 'Деректер қорлары', 'Алгоритмдер', 'Веб-әзірлеу', 'Ағылшын тілі'], en: ['Operating Systems', 'Databases', 'Algorithms', 'Web Development', 'English'] }[S.lang];
      let rows = N.map((n, i) => ({ n, c: [5, 4, 3, 5, 3][i], s: [92, 85, 78, 96, 88][i] })), target = 3.5, rem = 30;
      if (saved.rows) {
        rows = saved.rows.map(r => ({ n: r.n, c: Number(r.c), s: Number(r.s) }));
        target = Number(saved.target);
        rem = Number(saved.rem);
      }
      v.innerHTML = head(t('gpa_t'), t('gpa_sub')) + `<div class="grid g2" style="grid-template-columns:minmax(0,1.6fr) minmax(0,1fr)">
        <div class="card"><table class="t"><thead><tr><th>${t('course')}</th><th style="width:80px">${t('credits')}</th><th style="width:110px">${t('score')}</th><th style="width:60px"></th><th style="width:34px"></th></tr></thead><tbody id="gb"></tbody></table>
          <button class="btn ghost sm" id="ac" style="margin-top:10px">${t('add_course')}</button>
          <button class="btn sm" id="save-gpa" style="margin-top:10px">${t('save_gpa')}</button></div>
        <div><div class="card" style="text-align:center"><div style="color:var(--muted);font-size:13px">${t('gpa_your')}</div><div class="big" id="gv">0.00</div><div style="color:var(--muted)" id="gc"></div></div>
          <div class="card" style="margin-top:18px"><label class="field"><span>${t('gpa_target')}</span><input class="input" type="number" min="0" max="4" step=".05" id="gt" value="${target}"></label>
          <label class="field"><span>${t('gpa_rem')}</span><input class="input" type="number" min="1" max="200" id="gr" value="${rem}"></label><div id="gn" style="font-weight:600"></div></div></div></div>`;
      let shown = 0;
      const calc = () => {
        const {tc,g} = weighted(rows);
        const el = $('#gv', v), from = shown, t0 = performance.now(); shown = g;
        (function f(now) { const p = Math.min(1, (now - t0) / 500); el.textContent = (from + (g - from) * p).toFixed(2); if (p < 1) requestAnimationFrame(f); })(t0);
        $('#gc', v).textContent = `${tc} ${t('gpa_credits')}`;
        const need = (target * (tc + rem) - g * tc) / rem;
        $('#gn', v).innerHTML = need <= 0 ? `<span style="color:var(--teal)">✓ ${t('gpa_ok')}</span>` : need > 4 ? `<span style="color:var(--rose)">${t('gpa_impossible')}</span>` : `${t('gpa_need')}: <span style="color:var(--blue);font-size:22px">${need.toFixed(2)}</span>`;
      };
      const draw = () => {
        $('#gb', v).innerHTML = rows.map((r, i) => `<tr><td data-label="${t('course')}"><input class="input" aria-label="${t('course')}" data-k="n" data-i="${i}" value="${esc(r.n)}"></td><td data-label="${t('credits')}"><input class="input" type="number" min="1" max="30" aria-label="${t('credits')}" data-k="c" data-i="${i}" value="${r.c}"></td>
          <td data-label="${t('score')}"><input class="input" type="number" min="0" max="100" aria-label="${t('score')}" data-k="s" data-i="${i}" value="${r.s}"></td><td><b data-l="${i}" style="color:var(--blue)">${grade(+r.s || 0)[1]}</b></td><td><button class="x" data-d="${i}">✕</button></td></tr>`).join('');
        $$('[data-k]', v).forEach(el => el.oninput = () => { const i = +el.dataset.i; rows[i][el.dataset.k] = el.dataset.k === 'n' ? el.value : +el.value; const l = $(`[data-l="${i}"]`, v); if (l) l.textContent = grade(Math.max(0, +rows[i].s || 0))[1]; calc(); });
        $$('[data-d]', v).forEach(b => b.onclick = () => { rows.splice(+b.dataset.d, 1); draw(); calc(); });
      };
      draw(); calc();
      $('#save-gpa', v).onclick = async event => {
        const button = event.currentTarget;
        button.disabled = true;
        try {
          await post('gpa', { rows, target, rem });
          toast(t('saved'));
        } catch (error) {
          toast(error.message, true);
        } finally {
          button.disabled = false;
        }
      };
      $('#ac', v).onclick = () => { rows.push({ n: '', c: 3, s: 80 }); draw(); calc(); };
      $('#gt', v).oninput = e => { target = +e.target.value; calc(); };
      $('#gr', v).oninput = e => { rem = Math.max(1, +e.target.value || 1); calc(); };
    },

    async history(v) {
      let h = { messages: [], results: [], notes: [] }, tab = location.hash.match(/^#\/history\/(quiz|notes)$/)?.[1] || 'chat';
      v.innerHTML = head(t('hist_t'), t('hist_sub')) + `<div class="tabs" id="tabs"></div><div class="card" id="hb"><div class="skeleton" style="width:60%"></div><div class="skeleton" style="width:80%;margin-top:12px"></div></div><button class="btn ghost sm" id="clr" style="margin-top:16px">${t('h_clear')}</button>`;
      const fmt = ts => new Date(ts).toLocaleString(locale(), { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
      const draw = () => {
        $('#tabs', v).innerHTML = [['chat', 'h_chat'], ['quiz', 'h_quiz'], ['notes', 'h_notes']].map(([k, l]) => `<button data-tab="${k}" class="${k === tab ? 'on' : ''}">${t(l)}</button>`).join('');
        $$('[data-tab]', v).forEach(b => b.onclick = () => { tab = b.dataset.tab; draw(); });
        const list = tab === 'chat' ? h.messages.map((m, i) => {
          if (m.role !== 'user') return '';
          const reply = h.messages[i + 1];
          const answer = reply?.role === 'assistant' && reply.ts === m.ts
            ? `<div style="margin:8px 0;overflow-wrap:anywhere">${md(reply.text)}</div>` : '';
          return `<div class="list-item"><b>${esc(m.text)}</b>${answer}<div style="color:var(--muted);font-size:12px">${fmt(m.ts)}</div></div>`;
        }).reverse()
          : tab === 'quiz' ? h.results.slice().reverse().map(r => `<div class="list-item"><b>${esc(r.topic)}</b> — ${Number(r.score)} ${t('of')} ${Number(r.total)}<div style="color:var(--muted);font-size:12px">${fmt(r.ts)}</div></div>`)
          : h.notes.slice().reverse().map(n => `<div class="list-item"><b>${esc(n.object_id.split('/').pop())}</b><div>${md(n.summary)}</div><div style="color:var(--muted);font-size:12px">${fmt(n.ts)}</div></div>`);
        $('#hb', v).innerHTML = list.length ? list.join('') : `<div class="empty"><svg viewBox="0 0 160 100"><rect x="30" y="14" width="100" height="72" rx="14" fill="#e8f0fd"/><rect x="46" y="32" width="68" height="7" rx="3.5" fill="#9bbbed"/><rect x="46" y="48" width="48" height="7" rx="3.5" fill="#c4d8f6"/><rect x="46" y="64" width="58" height="7" rx="3.5" fill="#c4d8f6"/></svg><p>${t('h_empty')}</p></div>`;
      };
      try { h = await api('history'); } catch (e) { toast(e.message, true); }
      draw();
      $('#clr', v).onclick = async () => { try { await api('history', { method: 'DELETE' }); h = { messages: [], results: [], notes: [] }; draw(); toast(t('cleared')); } catch (e) { toast(e.message, true); } };
    },
  };

  function downloadICS(p) {
    const stamp = d => d.replace(/-/g, ''), nextDay = d => { const x = parseISO(d); x.setDate(x.getDate() + 1); return stamp(iso(x)); };
    const ev = [];
    p.days.forEach(d => d.blocks.forEach(b => ev.push(['Study: ' + b.subject + ' (' + b.hours + 'h)', d.date])));
    p.exams.forEach(e => ev.push(['EXAM: ' + e.name, e.date]));
    const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//AQYL Mentor//EN', ...ev.flatMap(([s, d], i) => ['BEGIN:VEVENT', `UID:aqyl-${i}-${stamp(d)}@mentor`, `DTSTAMP:${stamp(iso(new Date()))}T000000Z`, `DTSTART;VALUE=DATE:${stamp(d)}`, `DTEND;VALUE=DATE:${nextDay(d)}`, `SUMMARY:${s.replace(/[,;\n]/g, ' ')}`, 'END:VEVENT']), 'END:VCALENDAR'].join('\r\n');
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([ics], { type: 'text/calendar' })); a.download = 'exam-plan.ics'; a.click(); URL.revokeObjectURL(a.href);
  }

  /* ---------------- boot ---------------- */
  setTheme(S.theme); initLogin(); applyI18n();
  $('#theme').onclick = () => setTheme(S.theme === 'dark' ? 'light' : 'dark');
  $('#logout').onclick = async () => {
    try {
      await post('auth/logout', {});
      history.replaceState(null, '', location.pathname);
      location.reload();
    } catch {
      toast(t('net_err'), true);
    }
  };
  addEventListener('hashchange', () => { if (S.user) route(); });
  addEventListener('pageshow', event => { if (event.persisted) location.reload(); });
  api('auth/me').then(signedIn).catch(showLogin);
})();
