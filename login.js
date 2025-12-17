const container = document.getElementById('container');
const registerBtn = document.getElementById('register');
const loginBtn = document.getElementById('login');

if (registerBtn && container){
    registerBtn.addEventListener('click', () => {
        container.classList.add("active");
    });
}

if (loginBtn && container){
    loginBtn.addEventListener('click', () => {
        container.classList.remove("active");
    });
}

 
// Sign In / Sign Up front-end logic
const signInForm = document.querySelector('.form-container.sign-in form');
const signUpForm = document.querySelector('.form-container.sign-up form');

function ensureErrorEl(form){
    let err = form.querySelector('.form-error');
    if (!err){
        err = document.createElement('div');
        err.className = 'form-error';
        form.insertBefore(err, form.querySelector('button'));
    }
    return err;
}

function ensureSuccessEl(form){
    let el = form.querySelector('.form-success');
    if (!el){
        el = document.createElement('div');
        el.className = 'form-success';
        form.insertBefore(el, form.querySelector('button'));
    }
    return el;
}

function showError(errEl, msg){
    if (!errEl) return;
    errEl.textContent = msg;
    errEl.classList.add('show');
}
function hideError(errEl){
    if (!errEl) return;
    errEl.textContent = '';
    errEl.classList.remove('show');
}

function showSuccess(el, msg){
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
}
function hideSuccess(el){
    if (!el) return;
    el.textContent = '';
    el.classList.remove('show');
}

// API base resolver: prefer Flask backend at 127.0.0.1:5000, fall back to same origin
const DEFAULT_BACKEND = 'http://127.0.0.1:5000';
const API_BASE = (function(){
    try{
        const host = window.location.hostname || '';
        // If running on localhost, prefer Flask on port 5000 on the same hostname
        if (host === '127.0.0.1' || host === 'localhost') return `${window.location.protocol}//${host}:5000`;
        // Otherwise, prefer the default local backend if reachable by the browser
        return DEFAULT_BACKEND; // fallback; postJSON will attempt relative origin on failure
    }catch(e){
        return DEFAULT_BACKEND;
    }
})();

// Detect if the app is served under a subpath (e.g. /NCAssessmentDashboard when using XAMPP)
const APP_ROOT = (function(){
    try{
        // Only treat a subpath as APP_ROOT when served over HTTP(S) (not file://)
        if (!window.location.protocol || !window.location.protocol.startsWith('http')) return '';
        const parts = (window.location.pathname || '').split('/');
        // parts: ['', 'NCAssessmentDashboard', 'login', ...]
        if (parts.length > 1 && parts[1]) return '/' + parts[1];
        return '';
    }catch(e){
        return '';
    }
})();

// Map logical roles to local pages for redirects
function getLocalRedirect(role){
    if (!role) return 'USER/index.html';
    if (role === 'admin') return 'ADMIN/index.html';
    if (role === 'super_admin') return 'ADMIN/index.html';
    if (role === 'viewer') return 'VIEWER/Viewer.html';
    return 'USER/index.html';
}


async function postJSON(url, payload){
    // If no url or not API route, just post to url
    if (!url) return { ok:false, status:0, json:null, error: new Error('no url') };
    // Treat any path that contains /api/ as an API route, including /php-auth/api
    const isApi = (url.startsWith('/') && url.indexOf('/api/') !== -1) || url.startsWith('/api');
    const targets = [];
    if (isApi){
        // attempt first to the API_BASE (defaults to 127.0.0.1:5000), then fallback to relative path
        // Try targets in order: prefer app-root (XAMPP/subpath) first, then API_BASE (flask dev), then raw url
        if (APP_ROOT) targets.push(APP_ROOT + url);
        targets.push((API_BASE || DEFAULT_BACKEND) + url);
        targets.push(url);
    } else {
        targets.push(url);
    }

    let lastErr = null;
    for (const t of targets){
        try{
            const res = await fetch(t, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            });
            // Try to parse JSON; if parsing fails, capture the raw text for debugging
            let json = null;
            let text = null;
            try{ text = await res.text(); }catch(e){ text = null; }
            try{ json = text ? JSON.parse(text) : null; }catch(e){ json = null; }
            // If request successful, return immediately
            if (res.ok) return { ok: res.ok, status: res.status, json, text, target: t };
            // If this is an API target and we got a 404, 405 (method not allowed from static host),
            // or 5xx server error, try the next fallback target.
            if (isApi && (res.status === 404 || res.status === 405 || res.status >= 500)){
                console.warn('postJSON: non-ok status, trying next target:', t, res.status);
                lastErr = new Error('non-ok status: ' + res.status);
                // try next target
                continue;
            }
            // Otherwise return the response as-is (e.g., 400, 401, 409 client errors)
            return { ok: res.ok, status: res.status, json, text, target: t };
        }catch(e){
            lastErr = e;
            // try next target
            console.warn('postJSON target failed, trying next:', t, e);
            continue;
        }
    }
    return { ok: false, status: 0, json: null, error: lastErr };
}

// Sign In handler
if (signInForm){
    const errEl = ensureErrorEl(signInForm);
    signInForm.addEventListener('submit', async (ev) => {
        ev.preventDefault();
        hideError(errEl);
        hideSuccess(ensureSuccessEl(signInForm));
        const emailInput = signInForm.querySelector('input[type="email"]');
        const passInput = signInForm.querySelector('input[type="password"]');
        const roleSelect = signInForm.querySelector('#signin-role');
        const chosenRole = roleSelect ? roleSelect.value : null;
        const email = emailInput ? emailInput.value.trim() : '';
        const password = passInput ? passInput.value : '';

        if (!email || !password){
            const msg = 'Please enter your email and password.';
            showError(errEl, msg);
            if (window.showToast) showToast(msg, 'error');
            return;
        }

        // Disable button to prevent double submits
        const submitBtn = signInForm.querySelector('button');
        if (submitBtn) submitBtn.disabled = true;

        // Try the Flask backend login endpoint first (better for local dev),
        // falling back to PHP if needed is handled by postJSON targets.
        const res = await postJSON('/api/login', { email, password });

        if (submitBtn) submitBtn.disabled = false;

        if (!res.ok){
            // If network issue or backend unreachable, attempt local fallback login from localStorage.users
            if (!res || res.status === 0 || res.error){
                try{
                    const raw = localStorage.getItem('users');
                    const users = raw ? JSON.parse(raw) : {};
                    const localUser = users[email];
                    if (localUser && localUser.password === password){
                        try{ localStorage.setItem('authRole', localUser.role || chosenRole); localStorage.setItem('authEmail', email); localStorage.setItem('authToken','local-'+Date.now()); }catch(e){}
                        const successEl = ensureSuccessEl(signInForm);
                        showSuccess(successEl, `Login successful (local). Redirecting...`);
                        if (window.showToast) showToast('Logged in locally', 'success');
                        setTimeout(()=> window.location.href = getLocalRedirect(localUser.role || chosenRole), 700);
                        return;
                    }
                    const msg = 'Login service not reachable; no matching local account found. Try registering first.';
                    showError(errEl, msg);
                    if (window.showToast) showToast(msg, 'error');
                    console.warn('Login network/service issue:', res);
                    return;
                }catch(e){
                    console.warn('Local login fallback failed', e);
                    showError(errEl, 'Login service not reachable (check backend)');
                    return;
                }
            }

            // Non-network errors from server
            if (res.status === 401){
                showError(errEl, 'Invalid email or password');
            } else if (res.status === 404){
                showError(errEl, 'Login service unavailable (no backend route)');
            } else if (res.json && res.json.error){
                showError(errEl, res.json.error + (res.json.details ? '\nDetails: '+res.json.details : ''));
                    console.error('Login error response:', res.json, 'target:', res.target);
            } else if (res.text){
                showError(errEl, res.text);
                    console.error('Login error text response:', res.text, 'target:', res.target);
            } else {
                showError(errEl, 'Login failed. Please try again.');
            }
            return;
        }

        // Successful login. Store token and role if provided, show feedback and redirect.
        if (res.json){
            if (res.json.token) try{ localStorage.setItem('authToken', res.json.token); }catch(e){}
            if (res.json.role) try{ localStorage.setItem('authRole', res.json.role); }catch(e){}
            // fallback: store user role if nested in 'user' object
            if (!res.json.role && res.json.user && res.json.user.role) try{ localStorage.setItem('authRole', res.json.user.role); }catch(e){}
            try{ localStorage.setItem('authEmail', email); }catch(e){}
        }
        const successEl = ensureSuccessEl(signInForm);
        hideError(errEl);
        hideSuccess(ensureSuccessEl(signUpForm));
        const name = res.json && (res.json.name || res.json.full_name || (res.json.user && res.json.user.full_name));
        showSuccess(successEl, name ? `Welcome ${name}! Redirecting...` : 'Login successful. Redirecting...');
        const role = (res.json && (res.json.role || (res.json.user && res.json.user.role))) || null;
        const serverRedirect = res.json && res.json.redirect ? res.json.redirect : null;
        setTimeout(()=>{
            if (serverRedirect) {
                window.location.href = serverRedirect;
                return;
            }
            window.location.href = getLocalRedirect(role);
        }, 900);
    });
}

// Sign Up handler
if (signUpForm){
    const errEl = ensureErrorEl(signUpForm);
    const pwStrengthEl = document.getElementById('signup-pw-strength');
    const roleSelect = signUpForm.querySelector('#signup-role');
    const adminKeyInput = signUpForm.querySelector('#signup-adminkey');

    function checkPasswordStrength(pw){
        let score = 0;
        const tests = {
            length: pw.length >= 8,
            lower: /[a-z]/.test(pw),
            upper: /[A-Z]/.test(pw),
            digit: /[0-9]/.test(pw),
            special: /[^A-Za-z0-9]/.test(pw)
        };
        Object.values(tests).forEach(v => { if (v) score++; });
        let label = 'Weak';
        if (score >= 4) label = 'Strong';
        else if (score === 3) label = 'Medium';
        return { score, label, tests };
    }

    // Update strength UI while typing
    const pwInput = document.getElementById('signup-password');
    if (pwInput && pwStrengthEl){
        pwInput.addEventListener('input', () => {
            const v = pwInput.value || '';
            const s = checkPasswordStrength(v);
            pwStrengthEl.classList.remove('weak','medium','strong');
            if (s.score >= 4) {
                pwStrengthEl.classList.add('strong');
                pwStrengthEl.textContent = 'Strong';
            }
            else if (s.score === 3) {
                pwStrengthEl.classList.add('medium');
                pwStrengthEl.textContent = 'Medium';
            }
            else {
                pwStrengthEl.classList.add('weak');
                const missing = [];
                if (!s.tests.length) missing.push('8+ characters');
                if (!s.tests.upper) missing.push('an uppercase letter');
                if (!s.tests.lower) missing.push('a lowercase letter');
                if (!s.tests.digit) missing.push('a number');
                if (!s.tests.special) missing.push('a special character');
                pwStrengthEl.textContent = `Weak — missing: ${missing.join(', ')}`;
            }
        });
    }

    if (roleSelect && adminKeyInput){
        // show/hide admin/user key when role changes; handle super_admin selection with modal
        let previousRole = roleSelect.value || 'user';
        const superModal = document.getElementById('superKeyModal');
        const superInput = document.getElementById('superKeyModalInput');
        const superError = document.getElementById('superKeyModalError');
        const superConfirm = document.getElementById('superKeyModalConfirm');
        const superCancel = document.getElementById('superKeyModalCancel');
        const signupUserKeyInput = document.getElementById('signup-userkey');

        function showSuperModal(){
            if (!superModal) return;
            superInput.value = '';
            superError.style.display = 'none';
            superModal.setAttribute('aria-hidden','false');
            superInput.focus();
        }
        function hideSuperModal(){
            if (!superModal) return;
            superModal.setAttribute('aria-hidden','true');
            superError.style.display = 'none';
        }

        const updateKeyVisibility = () => {
            const val = roleSelect.value;
            // show only admin key when admin selected
            if (val === 'admin'){
                adminKeyInput.classList.add('show');
            } else {
                adminKeyInput.classList.remove('show');
            }
            // show only user key when user selected
            if (val === 'user'){
                if (signupUserKeyInput) signupUserKeyInput.classList.add('show');
                // show helper text if exists
            } else {
                if (signupUserKeyInput) signupUserKeyInput.classList.remove('show');
            }
            // If selecting Super Admin, show modal and revert selection until key accepted
            if (val === 'super_admin'){
                // show modal; keep previous selection recorded
                showSuperModal();
                // hide both inline key inputs while modal is pending
                adminKeyInput.classList.remove('show');
                if (signupUserKeyInput) signupUserKeyInput.classList.remove('show');
            }
            previousRole = val;
        };

        roleSelect.addEventListener('change', updateKeyVisibility);
        // initialize on load
        updateKeyVisibility();

        // Modal handlers
        if (superConfirm){
            superConfirm.onclick = () => {
                const provided = (superInput.value || '').trim();
                const stored = localStorage.getItem('superKey');
                if (!provided){ superError.textContent = 'Please enter the Super Key'; superError.style.display = 'block'; return; }
                // If a Super Key is defined, require it; otherwise advise using Admin panel
                if (stored && provided !== stored){ superError.textContent = 'Invalid Super Key'; superError.style.display = 'block'; return; }
                if (!stored){ superError.textContent = 'No Super Key defined. Set it on Admin > Key Manager first.'; superError.style.display = 'block'; return; }
                // Valid super key — set hidden input and close modal
                const hidden = document.getElementById('signup-superkey');
                if (hidden) hidden.value = provided;
                hideSuperModal();
                if (window.showToast) showToast('Super Key accepted', 'success');
                // ensure role stays super_admin
                roleSelect.value = 'super_admin';
            };
        }
        if (superCancel){
            superCancel.onclick = () => {
                hideSuperModal();
                // revert selection back to previous role or 'user'
                roleSelect.value = previousRole === 'super_admin' ? 'user' : previousRole;
                updateKeyVisibility();
            };
        }

        // close modal when clicking outside
        if (superModal) superModal.addEventListener('click', (e)=>{ if (e.target === superModal){ superCancel && superCancel.click(); } });
    }



    signUpForm.addEventListener('submit', async (ev) => {
        ev.preventDefault();
        hideError(errEl);
        const inputs = signUpForm.querySelectorAll('input');
        const fullName = inputs[0] ? inputs[0].value.trim() : '';
        const email = document.getElementById('signup-email') ? document.getElementById('signup-email').value.trim() : (inputs[1] ? inputs[1].value.trim() : '');
        const password = document.getElementById('signup-password') ? document.getElementById('signup-password').value : (inputs[2] ? inputs[2].value : '');
        const role = roleSelect ? (roleSelect.value || 'user') : 'user';
        const adminKey = adminKeyInput ? (adminKeyInput.value || '').trim() : '';
        const signupUserKeyInput = document.getElementById('signup-userkey');
        const signupSuperKeyInput = document.getElementById('signup-superkey');
        const userKeyVal = signupUserKeyInput ? (signupUserKeyInput.value || '').trim() : '';
        const superKeyVal = signupSuperKeyInput ? (signupSuperKeyInput.value || '').trim() : '';

        if (!fullName || !email || !password){
            showError(errEl, 'Please fill in all fields.');
            return;
        }

        // basic email regex
        const emailRe = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        if (!emailRe.test(email)){
            showError(errEl, 'Please enter a valid email address.');
            return;
        }

        if (password.length < 8){
            showError(errEl, 'Password must be at least 8 characters long.');
            return;
        }

        // Check password strength; require at least 'medium' (score >= 3 /5)
        const strength = checkPasswordStrength(password);
        if (strength.score < 3){
            showError(errEl, 'Password is too weak. Use uppercase, lowercase, numbers, and special characters.');
            return;
        }

        const storedAdminKey = localStorage.getItem('adminKey');
        const storedUserKey = localStorage.getItem('userKey');
        const storedSuperKey = localStorage.getItem('superKey');

        if (role === 'admin'){
            if (!adminKey){
                showError(errEl, 'Admin key is required when creating an admin account.');
                return;
            }
            if (storedAdminKey && adminKey !== storedAdminKey && adminKey !== storedSuperKey){
                showError(errEl, 'Invalid admin key');
                return;
            }
        }

        if (role === 'user'){
            if (!userKeyVal){
                showError(errEl, 'User key is required when creating a user account.');
                return;
            }
            if (storedUserKey && userKeyVal !== storedUserKey && userKeyVal !== storedAdminKey && userKeyVal !== storedSuperKey){
                showError(errEl, 'Invalid user key');
                return;
            }
        }

        if (role === 'super_admin'){
            if (!superKeyVal){
                showError(errEl, 'Super key is required when creating a super admin account.');
                return;
            }
            if (storedSuperKey && superKeyVal !== storedSuperKey){
                showError(errEl, 'Invalid or undefined Super Key. Please ask an existing Super Admin to set it first.');
                return;
            }
        }

        const submitBtn = signUpForm.querySelector('button');
        if (submitBtn) submitBtn.disabled = true;

        // include role and keys in payload; use /api/register for accounts
        const payload = { fullName, email, password, role };
        if (role === 'admin') payload.adminKey = adminKey;
        if (role === 'user') payload.userKey = userKeyVal;
        // Prefer Flask /api/register which will save to configured DB (MySQL/XAMPP when configured).
        const res = await postJSON('/api/register', payload);

        if (submitBtn) submitBtn.disabled = false;

        if (!res.ok){
            // Fallback: if backend not reachable (network error, status 0) or 404, save account locally
            if (!res || res.status === 0 || res.error || res.status === 404){
                try{
                    const raw = localStorage.getItem('users');
                    const users = raw ? JSON.parse(raw) : {};
                    if (users[email]){
                        showError(errEl, 'An account with this email already exists (local).');
                        return;
                    }
                    const userObj = {
                        fullName,
                        email,
                        password,
                        role,
                        adminKeyUsed: role === 'admin' ? adminKey || null : null,
                        userKeyUsed: role === 'user' ? userKeyVal || null : null,
                        superKeyUsed: role === 'super_admin' ? superKeyVal || null : null,
                        createdAt: new Date().toISOString()
                    };
                    users[email] = userObj;
                    localStorage.setItem('users', JSON.stringify(users));
                    try{ localStorage.setItem('authRole', role); localStorage.setItem('authEmail', email); localStorage.setItem('authToken', 'local-'+Date.now()); }catch(e){}
                    const successEl = ensureSuccessEl(signUpForm);
                    showSuccess(successEl, 'Registration successful! Redirecting...');
                    if (window.showToast) showToast('Registration saved locally. Redirecting...', 'success');
                    setTimeout(()=>{
                        window.location.href = getLocalRedirect(role);
                    }, 900);
                    return;
                }catch(e){
                    console.error('Local registration fallback failed', e);
                    showError(errEl, 'Registration failed (local fallback). See console for details.');
                    return;
                }
            }

            if (res.status === 409){
                showError(errEl, 'An account with this email already exists.');
            } else if (res.status === 404){
                showError(errEl, 'Registration service unavailable (no backend route)');
            } else if (res.json && res.json.error){
                showError(errEl, res.json.error + (res.json.details ? '\nDetails: '+res.json.details : ''));
                console.error('Registration error response:', res.json, 'target:', res.target);
            } else if (res.text){
                showError(errEl, res.text);
                console.error('Registration error text response:', res.text, 'target:', res.target);
            } else {
                // Provide more diagnostic info for network/fallback problems
                const errMsg = `Registration failed (status=${res.status || 0})` + (res.error ? `: ${res.error.message || res.error}` : '') + (res.target ? ` — target: ${res.target}` : '');
                showError(errEl, errMsg + '\nSee console for details.');
                console.error('Registration failure details:', res);
            }
            return;
        }

        // Successful account creation — store token and role if provided.
        if (res.json){
            if (res.json.token) try{ localStorage.setItem('authToken', res.json.token); }catch(e){}
            if (res.json.role) try{ localStorage.setItem('authRole', res.json.role); }catch(e){}
            if (!res.json.role && res.json.user && res.json.user.role) try{ localStorage.setItem('authRole', res.json.user.role); }catch(e){}

            // Mirror server-created user into localStorage.users so the account (and the key used) is available for local fallback
            try{
                const raw = localStorage.getItem('users');
                const users = raw ? JSON.parse(raw) : {};
                users[email] = {
                    fullName,
                    email,
                    password,
                    role,
                    adminKeyUsed: role === 'admin' ? adminKey || null : null,
                    userKeyUsed: role === 'user' ? (userKeyVal || (res.json.user && res.json.user.userKeyUsed) || null) : null,
                    superKeyUsed: role === 'super_admin' ? superKeyVal || null : null,
                    createdAt: (res.json && (res.json.createdAt || (res.json.user && res.json.user.createdAt))) || new Date().toISOString()
                };
                localStorage.setItem('users', JSON.stringify(users));
            }catch(e){ console.warn('Failed to mirror server user to local storage', e); }
        }

        // Show success and redirect accordingly
        hideError(errEl);
        const successEl = ensureSuccessEl(signUpForm);
        // prefer explicit role value from form, fallback to response
        const finalRole = role || (res.json && (res.json.role || (res.json.user && res.json.user.role)));
        const serverRedirect = res.json && res.json.redirect ? res.json.redirect : null;
        showSuccess(successEl, 'Registration successful! Redirecting...');
        const redirectTarget = serverRedirect || getLocalRedirect(finalRole);
        setTimeout(()=> window.location.href = redirectTarget, 900);
    });
}