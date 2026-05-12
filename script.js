// ============================================================================
// GLOBAL VARIABLES & DATABASE INITIALIZATION
// ============================================================================
let db;
let currentShopID = localStorage.getItem('smartpos_shop_id') || null; 
let shopName = "My Shop"; 
let waNumber = "";

let customersDB = []; 
let productsDB = []; 
let salesHistoryDB = [];
let dueCollectionHistoryDB = []; 
let expensesDB = [];
let holdInvoices = []; 
let cartItems = [];
let trashDB = []; // NEW: For Recycle Bin

let currentCustomerDue = 0; 
let cartTotal = 0;
let currentCostTab = 'daily'; 
let salesChart; 
let advAnalyticsChart;
let activeLedgerCus = ""; 

let currentCaptchaCode = "";
let isMaintenanceActive = false;

// ============================================================================
// CYBERSECURITY LAYER: XSS SANITIZATION & ENCRYPTION
// ============================================================================
function sanitizeInput(str) {
    if (typeof str !== 'string') return str;
    return str.replace(/[&<>"']/g, function(match) {
        const escape = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
        return escape[match];
    });
}
function encryptData(data) {
    try { return btoa(unescape(encodeURIComponent(JSON.stringify(data)))); } 
    catch (e) { return JSON.stringify(data); }
}
function decryptData(dataStr) {
    try { return JSON.parse(decodeURIComponent(escape(atob(dataStr)))); } 
    catch (e) { return JSON.parse(dataStr); }
}
function verifySecurityToken() {
    let isSuperAdmin = localStorage.getItem('is_super_admin');
    if (isSuperAdmin === 'true') {
        let sessionToken = sessionStorage.getItem('admin_session_active');
        if (sessionToken !== 'verified_by_system') {
            console.warn("🚨 Security Breach Detected! Unauthorized Admin Access.");
            localStorage.removeItem('is_super_admin');
            window.location.reload();
            return false;
        }
    }
    return true;
}

// ============================================================================
// SYSTEM LOAD & SKELETON LOADER
// ============================================================================
document.addEventListener("DOMContentLoaded", () => {
    let skeleton = document.getElementById('skeleton-loader');
    if (skeleton) skeleton.style.display = 'flex';
    document.querySelector('.pos-container').style.display = 'none';
    let landing = document.getElementById('saas-landing');
    if (landing) landing.style.display = 'none';

    currentShopID = localStorage.getItem('smartpos_shop_id');
    if (!currentShopID || currentShopID === "null" || currentShopID === "undefined") {
        showLoginPage();
    }
});

window.onload = function() {
    const firebaseConfig = {
        apiKey: "AIzaSyBgMVRoxVXLJCiRny-YQj0Ug-z4g6gt4fQ",
        authDomain: "poss-daad9.firebaseapp.com",
        projectId: "poss-daad9",
        storageBucket: "poss-daad9.firebasestorage.app",
        messagingSenderId: "1056012130294",
        appId: "1:1056012130294:web:351d75ee2b8c9e1f9419d7"
    };

    if (typeof firebase !== 'undefined') {
        if (!firebase.apps.length) firebase.initializeApp(firebaseConfig); 
        db = firebase.firestore();
        db.enablePersistence().catch(err => console.log("Persistence failed: ", err));
        initializeApp();
    } else {
        console.log("Firebase loaded offline.");
        initializeApp();
    }
};

function initializeApp() {
    currentShopID = localStorage.getItem('smartpos_shop_id');
    let isSuperAdmin = localStorage.getItem('is_super_admin');

    verifySecurityToken();
    loadGlobalBrandingFromCloud(); 
    loadGlobalNoticeToUI();
    loadPackageLimitsFromCloud(); 

    if (currentShopID && currentShopID !== "null" && isSuperAdmin !== 'true') {
        let exp = localStorage.getItem('local_expiresAt');
        let active = localStorage.getItem('local_isActive');
        
        if (active === 'false') {
            alert("❌ আপনার অ্যাকাউন্ট সাসপেন্ড করা হয়েছে!");
            return forceLogout();
        } else if (exp && Date.now() > parseInt(exp)) {
            alert("⚠️ অফলাইন মোড: আপনার লাইসেন্সের মেয়াদ শেষ! দয়া করে ইন্টারনেট কানেক্ট করে পেমেন্ট করুন।");
            return forceLogout();
        }
    }
    
    if (localStorage.getItem('return_to_admin') === 'true') {
        let returnBtn = document.createElement('button');
        returnBtn.innerHTML = '<i class="fa-solid fa-arrow-left"></i> Back to Admin Panel';
        returnBtn.style.cssText = 'position:fixed; top:10px; right:10px; z-index:9999; background:#ef4444; color:white; padding:10px 15px; border:none; border-radius:5px; font-weight:bold; cursor:pointer; box-shadow: 0 4px 6px rgba(0,0,0,0.3);';
        returnBtn.onclick = function() {
            localStorage.removeItem('return_to_admin');
            openAdminPanel(); 
        };
        document.body.appendChild(returnBtn);
    }

    if (currentShopID && currentShopID !== "null" && currentShopID !== "undefined") {
        checkMaintenanceStatus(() => checkSubscription()); 
    }
    
    updateTime(); 
    setInterval(updateTime, 1000); 
    checkNetworkStatus(); 
    window.addEventListener('online', checkNetworkStatus); 
    window.addEventListener('offline', checkNetworkStatus);
}

// ============================================================================
// LOGIN & CAPTCHA SYSTEM
// ============================================================================
function generateCaptcha() {
    const canvas = document.getElementById('captcha-canvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const chars = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
    let captcha = "";
    for (let i = 0; i < 6; i++) { captcha += chars[Math.floor(Math.random() * chars.length)]; }
    currentCaptchaCode = captcha; 

    for (let i = 0; i < 7; i++) {
        ctx.beginPath();
        ctx.moveTo(Math.random() * canvas.width, Math.random() * canvas.height);
        ctx.lineTo(Math.random() * canvas.width, Math.random() * canvas.height);
        ctx.strokeStyle = "#94a3b8"; 
        ctx.lineWidth = 1.5;
        ctx.stroke();
    }
    ctx.font = "bold 26px 'Arial', sans-serif";
    ctx.fillStyle = "#0f172a";
    ctx.textBaseline = "middle";
    for(let i = 0; i < captcha.length; i++) {
        ctx.save();
        ctx.translate(25 + (i * 20), 25);
        ctx.rotate((Math.random() - 0.5) * 0.5); 
        ctx.fillText(captcha[i], -10, 0);
        ctx.restore();
    }
}

function showLoginPage() {
    let skeleton = document.getElementById('skeleton-loader');
    if (skeleton) skeleton.style.display = 'none';
    document.querySelector('.pos-container').style.display = 'none';
    let landing = document.getElementById('saas-landing');
    if (landing) { landing.classList.remove('hidden'); landing.style.display = 'flex'; }
    generateCaptcha();
}

function showDashboard() {
    let skeleton = document.getElementById('skeleton-loader');
    if (skeleton) skeleton.style.display = 'none';
    let landing = document.getElementById('saas-landing');
    if (landing) landing.style.display = 'none';
    document.querySelector('.pos-container').style.display = 'flex';
    finalizeUIRender();
}

function guestLogin() {
    let phone = prompt("১৫ দিনের ফ্রি ট্রায়াল শুরু করতে আপনার মোবাইল নাম্বারটি দিন (ex: 017...):");
    if (!phone) return; 
    phone = phone.trim();
    if (phone.length < 11) { alert("❌ সঠিক মোবাইল নাম্বার দেওয়া আবশ্যক!"); return; }
    
    let trialStart = Date.now(); 
    let shopID = "TRIAL-" + trialStart;
    localStorage.setItem('smartpos_trial_start', trialStart.toString()); 
    localStorage.setItem('smartpos_shop_id', shopID);
    
    currentShopID = shopID; shopName = "Guest Shop"; waNumber = phone;
    localStorage.setItem(`pos_${shopID}_shopname`, shopName); 
    localStorage.setItem(`pos_${shopID}_wanumber`, waNumber);
    alert("✅ আপনার ১৫ দিনের ফ্রি ট্রায়াল শুরু হয়েছে!"); 
    window.location.reload(); 
}

function activateLicense() {
    let captchaInputElem = document.getElementById('login-captcha-input');
    if (captchaInputElem) {
        let userCaptcha = captchaInputElem.value.trim();
        if (!userCaptcha || userCaptcha !== currentCaptchaCode) {
            alert("❌ CAPTCHA কোড ভুল হয়েছে! দয়া করে ক্যানভাসে দেখানো সঠিক কোডটি লিখুন।");
            generateCaptcha(); 
            captchaInputElem.value = ""; 
            captchaInputElem.focus();
            return; 
        }
    }

    let keyInput = document.getElementById('license-key-input');
    if (!keyInput) return;
    let key = keyInput.value.trim().toUpperCase();
    if (!key) return alert("❌ License Key দিতে হবে!");

    let adminPass = localStorage.getItem('smartpos_admin_pass') || "ADMIN-PRO-MAX";
    if (key === adminPass.toUpperCase()) return checkAdminAccess();
    
    let btn = document.querySelector("button[onclick='activateLicense()']");
    if (btn) { btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Checking...'; btn.disabled = true; }

    if (!navigator.onLine) {
        if (btn) { btn.innerHTML = '<i class="fa-solid fa-right-to-bracket"></i> Login'; btn.disabled = false; }
        return alert("❌ ইন্টারনেট কানেকশন চেক করুন!");
    }

    checkMaintenanceStatus(() => {
        db.collection("licenses").doc(key).get().then((doc) => {
            if (btn) { btn.innerHTML = '<i class="fa-solid fa-right-to-bracket"></i> Login'; btn.disabled = false; }
            if (doc.exists) {
                let licenseData = doc.data();
                let pass = prompt("🔑 এই লাইসেন্সের পাসওয়ার্ডটি দিন:");
                if (!pass) return;

                if (licenseData.password === pass) {
                    let currentTime = Date.now();
                    if (currentTime > licenseData.expiresAt) {
                        alert("⚠️ আপনার লাইসেন্সের মেয়াদ শেষ হয়ে গেছে! দয়া করে রিনিউ করুন।");
                    } else if (licenseData.isActive === false) {
                        alert("🚫 আপনার লাইসেন্সটি অ্যাডমিন দ্বারা ব্লক করা হয়েছে!");
                    } else {
                        localStorage.setItem('smartpos_shop_id', key);
                        alert("✅ লগইন সফল হয়েছে!");
                        window.location.reload();
                    }
                } else { 
                    alert("❌ পাসওয়ার্ড ভুল হয়েছে!"); 
                    if (db && navigator.onLine) {
                        db.collection('security_alerts').add({
                            shopID: key, attemptedPass: pass, time: new Date().toLocaleString('en-US'), timestamp: Date.now(), warning: "Wrong Password Attempt"
                        });
                    }
                }
            } else { alert("❌ এই নামে কোনো License Key পাওয়া যায়নি!"); }
        }).catch((error) => {
            if (btn) { btn.innerHTML = '<i class="fa-solid fa-right-to-bracket"></i> Login'; btn.disabled = false; }
            alert("❌ সার্ভারের সাথে কানেক্ট করা যাচ্ছেবিধা হচ্ছে না!");
        });
    });
}

function checkMaintenanceStatus(callback) {
    if (db && navigator.onLine) {
        db.collection('system').doc('status').get().then(doc => {
            if (doc.exists && doc.data().maintenance === true) {
                if (localStorage.getItem('is_super_admin') !== 'true') {
                    alert("🚧 সার্ভার আপডেটের কাজ চলছে! দয়া করে কিছুক্ষণ পর আবার চেষ্টা করুন।");
                    return; 
                }
            }
            callback(); 
        }).catch(err => {
            console.warn("Skipping maintenance check");
            callback(); 
        });
    } else { callback(); }
}

function checkSubscription() {
    currentShopID = localStorage.getItem('smartpos_shop_id');
    if (!currentShopID || currentShopID === "null" || currentShopID === "undefined") return showLoginPage();

    let adminPass = localStorage.getItem('smartpos_admin_pass') || "ADMIN-PRO-MAX";
    if (currentShopID === adminPass.toUpperCase() || localStorage.getItem('is_super_admin') === 'true') {
        updateSubscriptionUI(null, false, true); loadDataAndSync(currentShopID); showDashboard(); return;
    }

    let isTrial = currentShopID.startsWith("TRIAL-");
    let now = Date.now();

    if (isTrial) {
        let trialStart = localStorage.getItem('smartpos_trial_start');
        if (!trialStart) { trialStart = now.toString(); localStorage.setItem('smartpos_trial_start', trialStart); }
        let daysUsed = Math.floor((now - parseInt(trialStart)) / (1000 * 60 * 60 * 24));
        
        if (daysUsed <= 15) { updateSubscriptionUI(null, true, false); loadDataAndSync(currentShopID); showDashboard();
        } else { alert("❌ আপনার ১৫ দিনের ফ্রি ট্রায়াল শেষ হয়ে গেছে! দয়া করে লাইসেন্স কিনুন।"); forceLogout(); }
    } else {
        if (!navigator.onLine) {
            updateSubscriptionUI({ validDays: 'Offline', expiresAt: Date.now() + 86400000, isActive: true }, false, false);
            loadDataAndSync(currentShopID); showDashboard(); return; 
        }
        if (db) {
            db.collection('licenses').doc(currentShopID).get().then(doc => {
                if (doc.exists) {
                    let data = doc.data();
                    localStorage.setItem('local_expiresAt', data.expiresAt.toString());
                    localStorage.setItem('local_isActive', data.isActive.toString());
                    localStorage.setItem('local_valid_days', data.validDays.toString()); 

                    if (data.isActive === false) { alert("❌ আপনার লাইসেন্সটি অ্যাডমিন প্যানেল থেকে সাসপেন্ড করা হয়েছে!"); forceLogout();
                    } else if (now > data.expiresAt) { alert("⚠️ আপনার লাইসেন্সের মেয়াদ শেষ হয়ে গেছে! দয়া করে রিনিউ করুন।"); forceLogout();
                    } else {
                        updateSubscriptionUI(data, false, false);
                        db.collection('licenses').doc(currentShopID).update({ lastLogin: Date.now() }).catch(e => {});
                        loadDataAndSync(currentShopID); showDashboard();
                    }
                } else { alert("❌ আপনার লাইসেন্সটি ডাটাবেসে পাওয়া যায়নি!"); forceLogout(); }
            }).catch(err => {
                console.warn("Auth failed: ", err);
                alert("⚠️ সিকিউরিটি এরর। পুনরায় লগইন করুন।");
                forceLogout();
            });
        }
    }
}

function forceLogout() { localStorage.removeItem('smartpos_shop_id'); currentShopID = null; window.location.reload(); }
function logoutSystem() { if (confirm("লগআউট করতে চান?")) { localStorage.removeItem('smartpos_shop_id'); localStorage.removeItem('is_super_admin'); currentShopID = null; window.location.reload(); } }
function changeUserPassword() { let currentKey = localStorage.getItem('smartpos_shop_id'); if (!currentKey) return alert("❌ লগইন করা নেই!"); let oldPass = prompt("বর্তমান পাসওয়ার্ড লিখুন:"); if (!oldPass) return; db.collection("licenses").doc(currentKey).get().then((doc) => { if (doc.exists && doc.data().password === oldPass) { let newPass = prompt("নতুন পাসওয়ার্ড লিখুন (কমপক্ষে ৬ অক্ষর):"); if (newPass && newPass.length >= 6) { db.collection("licenses").doc(currentKey).update({ password: newPass }).then(() => alert("✅ পরিবর্তন হয়েছে!")); } else { alert("❌ কমপক্ষে ৬ অক্ষর হতে হবে!"); } } else { alert("❌ পাসওয়ার্ড ভুল হয়েছে!"); } }); }

function updateSubscriptionUI(data, isTrial, isAdmin) {
    let typeElem = document.getElementById('profile-sub-type'); let statusElem = document.getElementById('profile-sub-status'); let expElem = document.getElementById('profile-sub-expiry'); let badgeElem = document.getElementById('sub-status-badge');
    if (!typeElem) return;
    if (isAdmin) {
        typeElem.innerText = "Lifetime Master / Admin"; statusElem.innerHTML = "<span style='color:#10b981;'>Active Always</span>"; expElem.innerHTML = "<span style='color:#10b981;'>Unlimited</span>"; if (badgeElem) badgeElem.innerHTML = '<i class="fa-solid fa-shield-halved" style="color:#10b981;"></i> Master Admin';
    } else if (isTrial) {
        let start = parseInt(localStorage.getItem('smartpos_trial_start') || Date.now()); let daysUsed = Math.floor((Date.now() - start) / (1000 * 60 * 60 * 24)); let left = 15 - daysUsed;
        typeElem.innerText = "Free Trial (15 Days)"; statusElem.innerHTML = "<span style='color:#f59e0b;'>Active (Guest)</span>"; expElem.innerText = `${left} Days Left`; if (badgeElem) badgeElem.innerHTML = `<i class="fa-solid fa-clock"></i> Trial: ${left} Days`;
    } else if (data) {
        typeElem.innerText = `Premium Pro (${data.validDays} Days)`; statusElem.innerHTML = data.isActive ? "<span style='color:#10b981;'>Active</span>" : "<span style='color:#ef4444;'>Suspended</span>";
        let expDate = new Date(data.expiresAt).toLocaleDateString('en-US'); let daysLeft = Math.floor((data.expiresAt - Date.now()) / (1000 * 60 * 60 * 24));
        expElem.innerText = `${expDate} (${daysLeft} Days Left)`; if (badgeElem) badgeElem.innerHTML = `<i class="fa-solid fa-circle-check" style="color:#10b981;"></i> Pro Active`;
    }
}

function showSubscriptionPlans() { 
    let modal = document.getElementById('subscriptionModal'); 
    if (modal) modal.classList.remove('hidden'); 
    
    let list = document.getElementById('customer-plan-list'); 
    list.innerHTML = `<h3 style="color:#000;">Loading prices...</h3>`;
    
    if (db && navigator.onLine) {
        db.collection('system').doc('payment_setup').get().then(doc => {
            let data = doc.exists ? doc.data() : { basicPrice: 500, proPrice: 5000, unlimitedPrice: 15000, bkashNumber: "01621244970" };
            
            list.innerHTML = `
            <div style="background:#fff; border: 2px solid #3b82f6; padding: 20px; border-radius: 8px;">
                <h3 style="color:#1e3a8a; margin-bottom:5px;">Monthly Plan</h3>
                <h2 style="color:#3b82f6; margin-bottom:15px;">৳${data.basicPrice || 500}</h2>
                <button class="btn btn-outline" style="width:100%;" onclick="submitPaymentTrxID('Basic', 30)"><i class="fa-solid fa-money-bill-transfer"></i> Submit TrxID</button>
            </div>
            <div style="background:#fff; border: 2px solid #10b981; padding: 20px; border-radius: 8px; position:relative;">
                <div style="position:absolute; top:-12px; right:10px; background:#ef4444; color:#fff; padding:2px 10px; border-radius:10px; font-size:12px;">Best Value</div>
                <h3 style="color:#064e3b; margin-bottom:5px;">Yearly Plan</h3>
                <h2 style="color:#10b981; margin-bottom:15px;">৳${data.proPrice || 5000}</h2>
                <button class="btn btn-outline" style="width:100%;" onclick="submitPaymentTrxID('Pro', 365)"><i class="fa-solid fa-money-bill-transfer"></i> Submit TrxID</button>
            </div>
            <div style="background:#fff; border: 2px solid #a855f7; padding: 20px; border-radius: 8px;">
                <h3 style="color:#4c1d95; margin-bottom:5px;">Unlimited / Lifetime</h3>
                <h2 style="color:#a855f7; margin-bottom:15px;">৳${data.unlimitedPrice || 15000}</h2>
                <button class="btn btn-outline" style="width:100%; border-color:#a855f7; color:#a855f7;" onclick="submitPaymentTrxID('Unlimited', 36500)"><i class="fa-solid fa-money-bill-transfer"></i> Submit TrxID</button>
            </div>
            <div style="grid-column: 1 / -1; margin-top: 15px; background: #e0f2fe; padding: 10px; border-radius: 5px; color: #000;">
                <b>Payment Number:</b> ${data.bkashNumber || 'N/A'} (bKash/Nagad Send Money)
            </div>`;
        });
    }
}

function submitPaymentTrxID(packageName, days) {
    if (!currentShopID) return alert("Please login first!");
    let trxId = prompt("বিকাশ বা নগদে পেমেন্ট করার পর আপনার Transaction ID (TrxID) টি নিচে দিন:");
    if (trxId && trxId.trim() !== "") {
        if (!db || !navigator.onLine) return alert("ইন্টারনেট কানেকশন নেই!");
        db.collection('payment_requests').add({ shopID: currentShopID, phone: waNumber || "N/A", package: packageName, daysToAdd: days, trxId: trxId.trim(), timestamp: Date.now(), status: 'Pending' }).then(() => alert("✅ আপনার পেমেন্ট রিকোয়েস্ট সাবমিট হয়েছে!"));
    }
}

// ============================================================================
// DATA SYNC & CLOUD STORAGE
// ============================================================================
function loadDataAndSync(shopId) {
    if (!shopId) return;
    loadSettings(); 
    let localCus = localStorage.getItem(`pos_${shopId}_customers`); if (localCus) customersDB = decryptData(localCus);
    let localProd = localStorage.getItem(`pos_${shopId}_products`); if (localProd) productsDB = decryptData(localProd);
    let localSale = localStorage.getItem(`pos_${shopId}_sales`); if (localSale) salesHistoryDB = decryptData(localSale);
    let localDue = localStorage.getItem(`pos_${shopId}_due_collections`); if (localDue) dueCollectionHistoryDB = decryptData(localDue);
    let localExp = localStorage.getItem(`pos_${shopId}_expenses`); if (localExp) expensesDB = decryptData(localExp);
    
    let isTrial = shopId.startsWith("TRIAL-");
    if (isTrial || !db || !navigator.onLine) { finalizeUIRender(); return; }
    
    db.collection('shops').doc(shopId).get().then((doc) => {
        if (doc.exists) { 
            let data = doc.data(); 
            const fixDates = (arr) => { if (!arr) return []; return arr.map(item => { if (item.rawDate && item.rawDate.seconds) { item.rawDate = item.rawDate.seconds * 1000; } return item; }); };
            if (data.customers && data.customers.length >= customersDB.length) customersDB = data.customers; 
            if (data.products && data.products.length >= productsDB.length) productsDB = data.products; 
            if (data.sales && data.sales.length >= salesHistoryDB.length) salesHistoryDB = fixDates(data.sales); 
            if (data.due_collections && data.due_collections.length >= dueCollectionHistoryDB.length) dueCollectionHistoryDB = fixDates(data.due_collections); 
            if (data.expenses && data.expenses.length >= expensesDB.length) expensesDB = fixDates(data.expenses); 
            shopName = data.shopName || "My Shop"; waNumber = data.waNumber || "";
            localStorage.setItem(`pos_${shopId}_shopname`, shopName); localStorage.setItem(`pos_${shopId}_wanumber`, waNumber);
            localStorage.setItem(`pos_${shopId}_user_name`, data.ownerName || ""); localStorage.setItem(`pos_${shopId}_user_email`, data.email || "");
            if (data.profilePic && data.profilePic.startsWith('data:image')) localStorage.setItem(`pos_${shopId}_user_pic`, data.profilePic); 
            saveDataLocally(shopId); finalizeUIRender();
        } else { finalizeUIRender(); }
    }).catch(() => finalizeUIRender());
}

function saveData() {
    if (!currentShopID) return;
    saveDataLocally(currentShopID);
    if (!currentShopID.startsWith("TRIAL-") && navigator.onLine && db) {
        db.collection('shops').doc(currentShopID).set({ customers: customersDB, products: productsDB, sales: salesHistoryDB, due_collections: dueCollectionHistoryDB, expenses: expensesDB, shopName: shopName, waNumber: waNumber, lastSync: new Date().toLocaleString() }, { merge: true }).catch(e => console.log("Cloud save delayed"));
    }
}

function saveDataLocally(shopId) {
    try {
        localStorage.setItem(`pos_${shopId}_customers`, encryptData(customersDB)); localStorage.setItem(`pos_${shopId}_products`, encryptData(productsDB)); localStorage.setItem(`pos_${shopId}_sales`, encryptData(salesHistoryDB)); localStorage.setItem(`pos_${shopId}_due_collections`, encryptData(dueCollectionHistoryDB)); localStorage.setItem(`pos_${shopId}_expenses`, encryptData(expensesDB));
    } catch (e) { alert("মেমোরি ফুল! কিছু অপ্রয়োজনীয় ডাটা মুছুন।"); }
}

function finalizeUIRender() {
    applyShopBranding(); applyGlobalBranding(); renderAllTables(); populateDropdowns(); renderSalesHistory(); updateCostUI(); initChart(); switchDashboardView('daily'); 
    if (!document.querySelector('.page-section.active')) switchPage('dashboard'); 
    if (document.getElementById('profile') && document.getElementById('profile').classList.contains('active')) loadUserProfileData(); 
    let dashHeader = document.querySelector('#dashboard .header-bar'); if (dashHeader) { dashHeader.classList.add('no-print'); if (!document.getElementById('btn-print-dash')) { dashHeader.insertAdjacentHTML('afterbegin', `<button id="btn-print-dash" class="btn btn-success" style="box-shadow: 0 2px 5px rgba(16, 185, 129, 0.4);" onclick="printReport('dashboard')"><i class="fa-solid fa-print"></i> Print</button>`); } }
}

// ============================================================================
// BRANDING, SETTINGS, DARK MODE, SMS API
// ============================================================================
function loadGlobalBrandingFromCloud() {
    if (db && navigator.onLine) {
        db.collection('system').doc('branding').get().then(doc => {
            if (doc.exists) {
                let data = doc.data();
                if (data.appName) localStorage.setItem('smartpos_app_name', data.appName); if (data.appLogo) localStorage.setItem('smartpos_global_logo', data.appLogo);
                let adminNameInput = document.getElementById('admin-global-app-name'); if (adminNameInput) adminNameInput.value = data.appName || "";
                let adminLogoPreview = document.getElementById('admin-global-logo-preview'); if (adminLogoPreview && data.appLogo) adminLogoPreview.src = data.appLogo;
                applyGlobalBranding(); 
            }
        });
    } else { applyGlobalBranding(); }
}

function saveGlobalBranding() {
    let appName = document.getElementById('admin-global-app-name').value.trim(); let appLogo = document.getElementById('admin-global-logo-preview').src;
    if (!appName) return alert("❌ অ্যাপের নাম দিতে হবে!"); if (appLogo.includes('via.placeholder.com')) appLogo = "";
    if (db && navigator.onLine) {
        db.collection('system').doc('branding').set({ appName: appName, appLogo: appLogo, updatedAt: Date.now() }).then(() => { alert("✅ গ্লোবাল ব্র্যান্ডিং সেভ হয়েছে!"); localStorage.setItem('smartpos_app_name', appName); if (appLogo) localStorage.setItem('smartpos_global_logo', appLogo); applyGlobalBranding(); });
    } else { alert("❌ ইন্টারনেট কানেকশন চেক করুন!"); }
}

function previewAdminLogo(event) { compressAndPreview(event, 'admin-global-logo-preview'); }

function applyGlobalBranding() {
    let appName = localStorage.getItem('smartpos_app_name') || "SmartPOS Pro"; let globalLogo = localStorage.getItem('smartpos_global_logo');
    let landingAppName = document.getElementById('landing-app-name'); if (landingAppName) landingAppName.innerText = appName;
    let sidebarAppName = document.getElementById('sidebar-app-name'); if (sidebarAppName) sidebarAppName.innerText = appName;
    if (globalLogo) { let landingIcon = document.getElementById('landing-app-icon'); if (landingIcon) { landingIcon.src = globalLogo; landingIcon.style.display = 'inline-block'; let defaultIcon = document.getElementById('landing-app-icon-default'); if (defaultIcon) defaultIcon.style.display = 'none'; } let sidebarIcon = document.getElementById('sidebar-app-icon'); if (sidebarIcon) { sidebarIcon.src = globalLogo; sidebarIcon.style.display = 'inline-block'; let defaultIcon = document.getElementById('sidebar-app-icon-default'); if (defaultIcon) defaultIcon.style.display = 'none'; } }
}

function applyShopBranding() {
    let shopNameText = currentShopID ? (localStorage.getItem(`pos_${currentShopID}_shopname`) || "My Shop") : "My Shop"; let userPic = currentShopID ? localStorage.getItem(`pos_${currentShopID}_user_pic`) : null; const logoTextH2 = document.getElementById('main-logo-text');
    if (logoTextH2) { if (userPic && userPic.startsWith('data:image')) { logoTextH2.innerHTML = `<div style="display: flex; align-items: center; justify-content: center; gap: 8px;"><img src="${userPic}" style="width: 40px; height: 40px; border-radius: 50%; object-fit: cover; border: 2px solid #38bdf8; box-shadow: 0 0 5px rgba(0,0,0,0.3);"><div style="display: flex; flex-direction: column; align-items: flex-start; line-height: 1.2;"><span id="shop-name-display" style="font-weight: bold; font-size: 18px; color: #fff;">${shopNameText}</span><span style="font-size: 10px; color: #cbd5e1; font-weight: normal;">Powered by SmartPOS Pro</span></div></div>`; } else { logoTextH2.innerHTML = `<div style="display: flex; align-items: center; justify-content: center; gap: 8px;"><i class="fa-solid fa-store" style="font-size: 24px; color: #38bdf8;"></i><div style="display: flex; flex-direction: column; align-items: flex-start; line-height: 1.2;"><span id="shop-name-display" style="font-weight: bold; font-size: 18px; color: #fff;">${shopNameText}</span><span style="font-size: 10px; color: #cbd5e1; font-weight: normal;">Powered by SmartPOS Pro</span></div></div>`; } }
}

function saveProfileData() {
    if (!currentShopID) return alert("Please login first!");
    
    let profileName = document.getElementById('profile-user-name') ? document.getElementById('profile-user-name').value : ""; 
    let profileShop = document.getElementById('profile-shop-name') ? document.getElementById('profile-shop-name').value : ""; 
    let profilePhone = document.getElementById('profile-user-phone') ? document.getElementById('profile-user-phone').value : ""; 
    let profileEmail = document.getElementById('profile-user-email') ? document.getElementById('profile-user-email').value : ""; 
    let displayImgElem = document.getElementById('display-profile-img'); 
    let imgData = displayImgElem ? displayImgElem.src : "";

    localStorage.setItem(`pos_${currentShopID}_user_name`, profileName); 
    localStorage.setItem(`pos_${currentShopID}_shopname`, profileShop); 
    localStorage.setItem(`pos_${currentShopID}_wanumber`, profilePhone); 
    localStorage.setItem(`pos_${currentShopID}_user_email`, profileEmail);
    if (imgData && !imgData.includes('via.placeholder.com')) localStorage.setItem(`pos_${currentShopID}_user_pic`, imgData);
    
    shopName = profileShop || "My Shop"; 
    waNumber = profilePhone || ""; 
    
    if (db && navigator.onLine && !currentShopID.startsWith("TRIAL-")) {
        db.collection('shops').doc(currentShopID).set({
            ownerName: profileName, 
            email: profileEmail, 
            shopName: shopName, 
            waNumber: waNumber, 
            profilePic: (imgData && !imgData.includes('via.placeholder.com')) ? imgData : ""
        }, { merge: true }).catch(e => console.log("Profile DB save delayed"));
    }
    
    applyShopBranding(); 
    alert("✅ Profile and Logo Saved Successfully!");
}

function saveSettings() {
    if (!currentShopID) return alert("Please login first!");
    let settings = { 
        shopAddress: document.getElementById('setting-shop-address') ? document.getElementById('setting-shop-address').value : "", 
        phone2: document.getElementById('setting-phone2') ? document.getElementById('setting-phone2').value : "",
        currency: document.getElementById('setting-currency') ? document.getElementById('setting-currency').value : "৳", 
        taxPercent: document.getElementById('setting-tax-percent') ? document.getElementById('setting-tax-percent').value : "0", 
        invHeader: document.getElementById('setting-inv-header') ? document.getElementById('setting-inv-header').value : "বিসমিল্লাহির রাহমানির রাহিম", 
        invNote: document.getElementById('setting-inv-note') ? document.getElementById('setting-inv-note').value : "এখানে যাবতীয় সামগ্রী খুচরা ও পাইকারি বিক্রয় করা হয়।", 
        invFooter: document.getElementById('setting-inv-footer') ? document.getElementById('setting-inv-footer').value : "বিঃ দ্রঃ বিক্রীত মাল ফেরত নেওয়া হয় না। ধন্যবাদ, আবার আসবেন।", 
        printSize: document.getElementById('setting-print-size') ? document.getElementById('setting-print-size').value : "a4", 
        showDue: document.getElementById('setting-show-due') ? document.getElementById('setting-show-due').checked : true, 
        language: document.getElementById('setting-language') ? document.getElementById('setting-language').value : "bn",
        darkMode: document.getElementById('setting-dark-mode') ? document.getElementById('setting-dark-mode').checked : false,
        smsApi: document.getElementById('setting-sms-api') ? document.getElementById('setting-sms-api').value : "",
        autoSMS: document.getElementById('setting-auto-sms') ? document.getElementById('setting-auto-sms').checked : false
    };
    localStorage.setItem(`pos_${currentShopID}_settings`, JSON.stringify(settings)); 
    alert("✅ Settings Saved Successfully!");
}

function loadSettings() {
    let saved = localStorage.getItem(`pos_${currentShopID}_settings`);
    if (saved) { 
        let settings = JSON.parse(saved); 
        if (document.getElementById('setting-shop-address')) document.getElementById('setting-shop-address').value = settings.shopAddress || ""; 
        if (document.getElementById('setting-phone2')) document.getElementById('setting-phone2').value = settings.phone2 || ""; 
        if (document.getElementById('setting-currency')) document.getElementById('setting-currency').value = settings.currency || "৳"; 
        if (document.getElementById('setting-tax-percent')) document.getElementById('setting-tax-percent').value = settings.taxPercent || "0"; 
        if (document.getElementById('setting-inv-header')) document.getElementById('setting-inv-header').value = settings.invHeader || "বিসমিল্লাহির রাহমানির রাহিম"; 
        if (document.getElementById('setting-inv-note')) document.getElementById('setting-inv-note').value = settings.invNote || "এখানে যাবতীয় সামগ্রী খুচরা ও পাইকারি বিক্রয় করা হয়।"; 
        if (document.getElementById('setting-inv-footer')) document.getElementById('setting-inv-footer').value = settings.invFooter || "বিঃ দ্রঃ বিক্রীত মাল ফেরত নেওয়া হয় না। ধন্যবাদ, আবার আসবেন।"; 
        if (document.getElementById('setting-print-size')) document.getElementById('setting-print-size').value = settings.printSize || "a4"; 
        if (document.getElementById('setting-show-due')) document.getElementById('setting-show-due').checked = settings.showDue; 
        if (document.getElementById('setting-language')) document.getElementById('setting-language').value = settings.language || "bn"; 
        
        if (document.getElementById('setting-dark-mode')) {
            document.getElementById('setting-dark-mode').checked = settings.darkMode;
            if (settings.darkMode) document.body.classList.add('dark-mode');
        }
        if (document.getElementById('setting-sms-api')) document.getElementById('setting-sms-api').value = settings.smsApi || ""; 
        if (document.getElementById('setting-auto-sms')) document.getElementById('setting-auto-sms').checked = settings.autoSMS || false; 
    }
}

function toggleDarkMode() {
    document.body.classList.toggle('dark-mode');
}

function sendAutoSMS(phone, name, amount) {
    let saved = localStorage.getItem(`pos_${currentShopID}_settings`);
    if (!saved) return;
    let settings = JSON.parse(saved);

    if (settings.autoSMS && settings.smsApi && phone && phone !== "N/A") {
        let message = `প্রিয় ${name}, ${shopName}-এ আপনার আজকের বিল ৳${amount}। ধন্যবাদ!`;
        let apiUrl = settings.smsApi
            .replace('{phone}', phone)
            .replace('{msg}', encodeURIComponent(message))
            .replace('{amount}', amount)
            .replace('[PHONE]', phone)
            .replace('[MESSAGE]', encodeURIComponent(message));
        
        if (!apiUrl.includes(phone)) {
            apiUrl += `&number=${phone}&message=${encodeURIComponent(message)}`;
        }
        fetch(apiUrl).then(res => console.log("SMS Sent")).catch(e => console.log("SMS Failed"));
    }
}

// ============================================================================
// PACKAGE LIMIT & QUOTA MANAGEMENT (ADMIN)
// ============================================================================
function savePackageLimits() {
    let limits = {
        basicProd: parseInt(document.getElementById('limit-basic-prod').value) || 500,
        basicBill: parseInt(document.getElementById('limit-basic-bill').value) || 1000,
        proProd: parseInt(document.getElementById('limit-pro-prod').value) || 5000,
        proBill: parseInt(document.getElementById('limit-pro-bill').value) || 10000,
        trialProd: parseInt(document.getElementById('limit-trial-prod').value) || 50,
        trialBill: parseInt(document.getElementById('limit-trial-bill').value) || 100
    };
    if (db && navigator.onLine) {
        db.collection('system').doc('package_limits').set(limits).then(() => {
            alert("✅ প্যাকেজ লিমিট সফলভাবে সেভ হয়েছে!");
            localStorage.setItem('global_package_limits', JSON.stringify(limits));
        });
    }
}

function loadPackageLimitsFromCloud() {
    if (db && navigator.onLine) {
        db.collection('system').doc('package_limits').get().then(doc => {
            if (doc.exists) {
                let data = doc.data();
                localStorage.setItem('global_package_limits', JSON.stringify(data));
                if (document.getElementById('limit-basic-prod')) {
                    document.getElementById('limit-basic-prod').value = data.basicProd || 500;
                    document.getElementById('limit-basic-bill').value = data.basicBill || 1000;
                    document.getElementById('limit-pro-prod').value = data.proProd || 5000;
                    document.getElementById('limit-pro-bill').value = data.proBill || 10000;
                    document.getElementById('limit-trial-prod').value = data.trialProd || 50;
                    document.getElementById('limit-trial-bill').value = data.trialBill || 100;
                }
            }
        });
    }
}

function checkUsageLimit(type) {
    let isSuperAdmin = localStorage.getItem('is_super_admin');
    if (isSuperAdmin === 'true') return true;

    let limits = JSON.parse(localStorage.getItem('global_package_limits')) || {
        basicProd: 500, basicBill: 1000, proProd: 5000, proBill: 10000, trialProd: 50, trialBill: 100
    };
    
    let isTrial = currentShopID && currentShopID.startsWith("TRIAL-");
    let validDays = parseInt(localStorage.getItem('local_valid_days')) || 30;

    let maxProd, maxBill;
    if (isTrial) { maxProd = limits.trialProd; maxBill = limits.trialBill; } 
    else if (validDays <= 31) { maxProd = limits.basicProd; maxBill = limits.basicBill; } 
    else if (validDays <= 366) { maxProd = limits.proProd; maxBill = limits.proBill; } 
    else { return true; }

    if (type === 'product') {
        if (productsDB.length >= maxProd) {
            alert(`⚠️ প্যাকেজ লিমিট! আপনার প্যাকেজে সর্বোচ্চ ${maxProd} টি প্রোডাক্ট অ্যাড করা যাবে। আনলিমিটেড এক্সেস পেতে প্যাকেজ আপগ্রেড করুন।`);
            return false;
        }
    } else if (type === 'bill') {
        if (salesHistoryDB.length >= maxBill) {
            alert(`⚠️ প্যাকেজ লিমিট! আপনার প্যাকেজে সর্বোচ্চ ${maxBill} টি বিল করতে পারবেন। দয়া করে প্যাকেজ আপগ্রেড করুন।`);
            return false;
        }
    }
    return true;
}

// ============================================================================
// MASTER ADMIN: DASHBOARD, SEARCH, MAINTENANCE
// ============================================================================
function checkAdminAccess() {
    let pass = prompt("🔒 Enter Master Admin Password:"); let currentPass = localStorage.getItem('smartpos_admin_pass') || "ADMIN-PRO-MAX";
    if (pass === currentPass) {
        let skeleton = document.getElementById('skeleton-loader'); if (skeleton) skeleton.style.display = 'none';
        localStorage.setItem('is_super_admin', 'true'); sessionStorage.setItem('admin_session_active', 'verified_by_system');
        document.querySelector('.pos-container').style.display = 'none'; let adminPanel = document.getElementById('super-admin-panel'); if (adminPanel) { adminPanel.classList.remove('hidden'); adminPanel.style.display = 'block'; }
        loadMasterDatabase(); loadSupportTickets(); loadSecurityAndAuditLogs(); loadPaymentRequests(); alert("Welcome Boss! 🚀 Security Layer Active.");
    } else if (pass) { alert("❌ Wrong Password! Access Denied."); }
}

function openAdminPanel() { checkAdminAccess(); }
function logoutAdmin() { localStorage.removeItem('is_super_admin'); sessionStorage.removeItem('admin_session_active'); let adminPanel = document.getElementById('super-admin-panel'); if (adminPanel) { adminPanel.classList.add('hidden'); adminPanel.style.display = 'none'; } document.querySelector('.pos-container').style.display = 'flex'; checkSubscription(); }

function loadMasterDatabase() {
    if (!db || !navigator.onLine) { let tbody = document.getElementById('master-shop-list'); if (tbody) tbody.innerHTML = '<tr><td colspan="4" style="text-align:center; padding: 20px;">Offline Mode: Connect to internet to see User List</td></tr>'; return; }
    db.collection('licenses').get().then(snapshot => {
        let tbody = document.getElementById('master-shop-list'); if (!tbody) return; tbody.innerHTML = '';
        let total = 0, pro = 0, trial = 0, totalRevenue = 0; let now = Date.now();
        snapshot.forEach(doc => {
            let d = doc.data(); total++; let isExpired = now > d.expiresAt; let status = d.isActive ? (isExpired ? 'Expired' : (d.shopID.startsWith('TRIAL') ? 'Trial' : 'Active Pro')) : 'Suspended';
            if (status === 'Active Pro' || isExpired) { pro++; if (d.validDays <= 30) totalRevenue += 500; else if (d.validDays >= 365) totalRevenue += 5000; else totalRevenue += (Math.ceil(d.validDays / 30) * 500); } else { trial++; }
            let bg = d.isActive && !isExpired ? '#1e293b' : 'rgba(239, 68, 68, 0.2)'; let expDate = new Date(d.expiresAt).toLocaleDateString('en-US'); let statusColor = d.isActive && !isExpired ? '#10b981' : '#ef4444'; let lastActiveStr = d.lastLogin ? new Date(d.lastLogin).toLocaleDateString() : "Never";
            tbody.innerHTML += `<tr style="background: ${bg}; border-bottom: 1px solid #334155;"><td style="padding: 12px;"><b style="color: #38bdf8; font-size: 16px;">${d.shopID}</b><br><small style="color: #cbd5e1;">Pass: <b id="pass-txt-${doc.id}">${d.password}</b></small></td><td style="padding: 12px;"><span style="color: #cbd5e1;">${d.validDays} Days</span><br><small style="color: #94a3b8;"><i class="fa-solid fa-clock"></i> Last Active: ${lastActiveStr}</small></td><td style="padding: 12px;"><b style="color: ${statusColor};">${status}</b><br><small style="color: #cbd5e1;"><i class="fa-regular fa-calendar-xmark"></i> Exp: ${expDate}</small></td><td style="padding: 12px; display: flex; gap: 5px; flex-wrap: wrap;"><button class="btn btn-info btn-small" onclick="loginAsUser('${d.shopID}')" title="Login as User"><i class="fa-solid fa-right-to-bracket"></i></button><button class="btn btn-info btn-small" onclick="viewUserStats('${doc.id}')" title="View Shop Stats"><i class="fa-solid fa-chart-pie"></i></button><button class="btn btn-success btn-small" onclick="extendLicense('${doc.id}')" title="Extend License"><i class="fa-solid fa-plus"></i></button><button class="btn btn-primary btn-small" onclick="resetUserPass('${doc.id}')" title="Reset User Password"><i class="fa-solid fa-key"></i></button><button class="btn btn-warning btn-small" onclick="toggleShopStatus('${doc.id}', ${d.isActive})">${d.isActive ? '<i class="fa-solid fa-ban"></i>' : '<i class="fa-solid fa-check"></i>'}</button><button class="btn btn-danger btn-small" onclick="deleteAdminShop('${doc.id}')"><i class="fa-solid fa-trash"></i></button></td></tr>`;
        });
        if (document.getElementById('admin-stat-total')) document.getElementById('admin-stat-total').innerText = total; if (document.getElementById('admin-stat-pro')) document.getElementById('admin-stat-pro').innerText = pro; if (document.getElementById('admin-stat-trial')) document.getElementById('admin-stat-trial').innerText = trial; if (document.getElementById('admin-stat-revenue')) document.getElementById('admin-stat-revenue').innerText = `৳ ${totalRevenue.toLocaleString()}`;
    }).catch(err => console.log("Error loading user list:", err));
}

function savePaymentSettings() { 
    let bkash = document.getElementById('admin-bkash-number').value; 
    let basic = document.getElementById('admin-basic-price').value || 500; 
    let pro = document.getElementById('admin-pro-price').value || 5000; 
    let unlimited = document.getElementById('admin-unlimited-price') ? document.getElementById('admin-unlimited-price').value : 10000; 
    
    db.collection('system').doc('payment_setup').set({ 
        bkashNumber: bkash, basicPrice: basic, proPrice: pro, unlimitedPrice: unlimited 
    }).then(() => alert("✅ Payment Settings Saved!")); 
}

function extendLicense(id) { let extraDays = prompt("কত দিন বাড়াতে চান? (উদাঃ 30)"); if (extraDays && !isNaN(extraDays)) { let days = parseInt(extraDays); db.collection('licenses').doc(id).get().then(doc => { if (doc.exists) { let data = doc.data(); let currentExp = new Date(data.expiresAt); if (Date.now() > data.expiresAt) currentExp = new Date(); currentExp.setDate(currentExp.getDate() + days); db.collection('licenses').doc(id).update({ expiresAt: currentExp.getTime(), validDays: data.validDays + days, isActive: true }).then(() => { alert(`✅ মেয়াদ ${days} দিন বাড়ানো হয়েছে!`); loadMasterDatabase(); }); } }); } }
function resetUserPass(id) { let newPass = prompt("নতুন পাসওয়ার্ড লিখুন:"); if (newPass && newPass.length >= 4) { db.collection('licenses').doc(id).update({ password: newPass }).then(() => { alert("✅ পাসওয়ার্ড রিসেট সফল হয়েছে!"); loadMasterDatabase(); }); } else if (newPass) { alert("❌ কমপক্ষে ৪ অক্ষর হতে হবে!"); } }
function viewUserStats(shopId) { if (!db || !navigator.onLine) return alert("❌ ইন্টারনেট নেই!"); alert("⏳ ডাটা চেক করা হচ্ছে..."); db.collection('shops').doc(shopId).get().then(doc => { if (doc.exists) { let data = doc.data(); let pCount = data.products ? data.products.length : 0; let sCount = data.sales ? data.sales.length : 0; let cCount = data.customers ? data.customers.length : 0; let eCount = data.expenses ? data.expenses.length : 0; alert(`📊 Stats for [${shopId}]\n\n🏪 Shop: ${data.shopName || "N/A"}\n📞 Phone: ${data.waNumber || "N/A"}\n\n📦 Products: ${pCount}\n🛒 Sales: ${sCount}\n👥 Customers: ${cCount}\n💸 Expenses: ${eCount}\n\n📅 Last Sync: ${data.lastSync || 'অজানা'}`); } else { alert("⚠️ ডাটা নেই! (হয়তো অফলাইনে চালাচ্ছে)"); } }).catch(err => alert("❌ এরর: " + err.message)); }
function cleanExpiredTrials() { if (!confirm("⚠️ সকল মেয়াদোত্তীর্ণ ট্রায়াল অ্যাকাউন্ট পার্মানেন্টলি মুছতে চান?")) return; if (!db || !navigator.onLine) return alert("❌ ইন্টারনেট নেই!"); let now = Date.now(); let deleteCount = 0; let batch = db.batch(); db.collection('licenses').get().then(snap => { snap.forEach(doc => { let d = doc.data(); if (d.shopID.startsWith('TRIAL-') && now > d.expiresAt) { batch.delete(doc.ref); let shopRef = db.collection('shops').doc(doc.id); batch.delete(shopRef); deleteCount++; } }); if (deleteCount > 0) { batch.commit().then(() => { alert(`✅ ${deleteCount} টি ট্রায়াল মুছে ফেলা হয়েছে!`); loadMasterDatabase(); }).catch(err => alert("❌ এরর: " + err.message)); } else { alert("👍 ডাটাবেস একদম ক্লিন আছে!"); } }); }
function loginAsUser(targetShopId) { if (confirm("এই ইউজারের ড্যাশবোর্ডে লগইন করতে চান?")) { localStorage.setItem('return_to_admin', 'true'); localStorage.setItem('smartpos_shop_id', targetShopId); window.location.reload(); } }

function downloadMasterBackup() { if (!db || !navigator.onLine) return alert("❌ ইন্টারনেট নেই!"); let btn = document.getElementById('btn-master-backup'); if (btn) { btn.innerHTML = 'Downloading...'; btn.disabled = true; } let masterData = { exportDate: new Date().toLocaleString(), timestamp: Date.now(), licenses: [], shopsData: [] }; db.collection('licenses').get().then(licenseSnap => { licenseSnap.forEach(doc => masterData.licenses.push({ id: doc.id, ...doc.data() })); return db.collection('shops').get(); }).then(shopSnap => { shopSnap.forEach(doc => masterData.shopsData.push({ id: doc.id, ...doc.data() })); let dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(masterData, null, 2)); let dlAnchorElem = document.createElement('a'); dlAnchorElem.setAttribute("href", dataStr); dlAnchorElem.setAttribute("download", "SmartPOS_Master_Backup_" + new Date().toISOString().split('T')[0] + ".json"); document.body.appendChild(dlAnchorElem); dlAnchorElem.click(); dlAnchorElem.remove(); if (btn) { btn.innerHTML = 'Download Master Backup'; btn.disabled = false; } alert("✅ ব্যাকআপ ডাউনলোড হয়েছে!"); }).catch(err => { if (btn) { btn.innerHTML = 'Download Master Backup'; btn.disabled = false; } alert("❌ এরর: " + err.message); }); }

function sendGlobalNotice() { let noticeText = document.getElementById('admin-notice-text').value.trim(); if (!noticeText) return; if (!db || !navigator.onLine) return; db.collection('system').doc('announcement').set({ message: noticeText, updatedAt: Date.now() }).then(() => { alert("✅ নোটিশ পাঠানো হয়েছে!"); loadGlobalNoticeToUI(); }); }
function clearGlobalNotice() { if (confirm("নোটিশ সরিয়ে ফেলতে চান?")) { if (!db || !navigator.onLine) return; db.collection('system').doc('announcement').set({ message: "" }).then(() => { document.getElementById('admin-notice-text').value = ""; let bar = document.getElementById('global-notice-bar'); if (bar) bar.style.display = 'none'; alert("✅ রিমুভ করা হয়েছে!"); }); } }
function searchAdminUsers() { let filter = document.getElementById('admin-search-user').value.toUpperCase(); let trs = document.querySelectorAll('#master-shop-list tr'); trs.forEach(tr => { tr.style.display = tr.innerText.toUpperCase().indexOf(filter) > -1 ? "" : "none"; }); }
function filterAdminTable(status) { let trs = document.querySelectorAll('#master-shop-list tr'); trs.forEach(tr => { let text = tr.innerText; if (status === 'All') tr.style.display = ""; else if (status === 'Active') tr.style.display = (text.includes('Active Pro') || text.includes('Trial')) ? "" : "none"; else if (status === 'Expired') tr.style.display = text.includes('Expired') ? "" : "none"; }); }
function loadGlobalNoticeToUI() { if (db && navigator.onLine) { db.collection('system').doc('announcement').get().then(doc => { if (doc.exists) { let data = doc.data(); let noticeBar = document.getElementById('global-notice-bar'); let marqueeText = document.getElementById('notice-marquee-text'); if (data.message && data.message.trim() !== "") { if (marqueeText) marqueeText.innerText = "📢 অ্যাডমিন নোটিশ: " + data.message; if (noticeBar) noticeBar.style.display = 'block'; let adminBox = document.getElementById('admin-notice-text'); if (adminBox) adminBox.value = data.message; } else { if (noticeBar) noticeBar.style.display = 'none'; } } }); } }

function loadPaymentRequests() { if (!db || !navigator.onLine) return; db.collection('payment_requests').where('status', '==', 'Pending').get().then(snapshot => { let tbody = document.getElementById('admin-payment-list'); if (!tbody) return; tbody.innerHTML = ''; if (snapshot.empty) { tbody.innerHTML = '<tr><td colspan="4" style="text-align:center; padding:15px; color:#cbd5e1;">কোনো নতুন পেমেন্ট নেই।</td></tr>'; return; } snapshot.forEach(doc => { let data = doc.data(); tbody.innerHTML += `<tr style="border-bottom: 1px solid #334155; background: rgba(16, 185, 129, 0.1);"><td style="padding: 10px; font-weight: bold; color: #38bdf8;">${data.shopID}<br><small style="color:#94a3b8;">${data.phone}</small></td><td style="padding: 10px; color: #f8fafc;">${data.package} <small>(${data.daysToAdd} Days)</small></td><td style="padding: 10px; font-family: monospace; font-size: 15px; color: #f59e0b; font-weight: bold;">${data.trxId}</td><td style="padding: 10px; display: flex; gap: 5px;"><button class="btn btn-success btn-small" onclick="approvePayment('${doc.id}', '${data.shopID}', ${data.daysToAdd})">Approve</button><button class="btn btn-danger btn-small" onclick="rejectPayment('${doc.id}')">Reject</button></td></tr>`; }); }); }
function approvePayment(docId, shopId, daysToAdd) { if (!confirm("পেমেন্ট Approve করবেন?")) return; db.collection('payment_requests').doc(docId).update({ status: 'Approved' }); db.collection('licenses').doc(shopId).get().then(doc => { if (doc.exists) { let data = doc.data(); let currentExp = new Date(data.expiresAt); if (Date.now() > data.expiresAt) currentExp = new Date(); currentExp.setDate(currentExp.getDate() + daysToAdd); db.collection('licenses').doc(shopId).update({ expiresAt: currentExp.getTime(), validDays: data.validDays + daysToAdd, isActive: true }).then(() => { alert(`✅ ${daysToAdd} দিন বাড়ানো হয়েছে।`); loadPaymentRequests(); loadMasterDatabase(); }); } }); }
function rejectPayment(docId) { if (confirm("পেমেন্ট রিজেক্ট করবেন?")) { db.collection('payment_requests').doc(docId).update({ status: 'Rejected' }).then(() => loadPaymentRequests()); } }
function exportUsersToCSV() { let trs = document.querySelectorAll('#master-shop-list tr'); if (trs.length === 0) return; let csvContent = "data:text/csv;charset=utf-8,Shop ID,Password,Valid Days,Status\n"; trs.forEach(tr => { let cols = tr.querySelectorAll('td'); if (cols.length >= 3) { let shopId = cols[0].querySelector('b').innerText; let pass = cols[0].querySelector('small b').innerText; let days = cols[1].innerText.replace(' Days', '').trim(); let status = cols[2].querySelector('b').innerText; csvContent += `${shopId},${pass},${days},${status}\n`; } }); let encodedUri = encodeURI(csvContent); let link = document.createElement("a"); link.setAttribute("href", encodedUri); link.setAttribute("download", "SmartPOS_Users_" + new Date().toLocaleDateString() + ".csv"); document.body.appendChild(link); link.click(); link.remove(); }
function toggleMaintenanceMode() { isMaintenanceActive = !isMaintenanceActive; db.collection('system').doc('status').set({ maintenance: isMaintenanceActive }).then(() => { let btn = document.getElementById('btn-maintenance'); if (isMaintenanceActive) { btn.innerHTML = 'Disable Maintenance'; btn.classList.replace('btn-danger', 'btn-success'); alert("⚠️ Maintenance Mode ON!"); } else { btn.innerHTML = 'Enable Maintenance Mode'; btn.classList.replace('btn-success', 'btn-danger'); alert("✅ Maintenance Mode OFF!"); } }); }

// SUPPORT TICKET AND ADMIN REPLY FIXES
function loadSupportTickets() { 
    if (!db || !navigator.onLine) return; 
    db.collection('support_tickets').orderBy('timestamp', 'desc').get().then(snapshot => { 
        let tbody = document.getElementById('admin-support-list'); if (!tbody) return; tbody.innerHTML = ''; 
        if (snapshot.empty) { tbody.innerHTML = '<tr><td colspan="4" style="text-align:center; padding:15px; color:#cbd5e1;">কোনো মেসেজ নেই।</td></tr>'; return; } 
        snapshot.forEach(doc => { 
            let data = doc.data(); 
            let dateStr = new Date(data.timestamp).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute:'2-digit' }); 
            let bg = data.status === 'Pending' ? 'rgba(239, 68, 68, 0.1)' : 'transparent'; 
            tbody.innerHTML += `<tr style="border-bottom: 1px solid #334155; background: ${bg};"><td style="padding: 10px; font-size: 13px; color: #cbd5e1;">${dateStr}</td><td style="padding: 10px; font-weight: bold; color: #38bdf8;">${data.shopID}<br><small style="color:#94a3b8;">${data.phone}</small></td><td style="padding: 10px; color: #f8fafc; font-size: 14px;">${data.message}</td><td style="padding: 10px;"><button class="btn btn-success btn-small" onclick="resolveTicket('${doc.id}', '${data.phone}')">Reply</button> <button class="btn btn-danger btn-small" onclick="deleteTicket('${doc.id}')">Del</button></td></tr>`; 
        }); 
    }); 
}

function resolveTicket(ticketId, phone) { 
    let reply = prompt("ইউজারের জন্য রিপ্লাই মেসেজ লিখুন:");
    if (reply !== null) { 
        db.collection('support_tickets').doc(ticketId).update({ status: 'Solved', adminReply: reply }).then(() => { 
            loadSupportTickets(); 
            if (phone && phone !== "N/A" && phone !== "") { 
                window.open(`https://wa.me/88${phone}?text=আপনার%20সাপোর্ট%20টিকিটের%20রিপ্লাই:%20${encodeURIComponent(reply)}`, '_blank'); 
            } else { alert("✅ রিপ্লাই সেভ হয়েছে!"); }
        }); 
    } 
}

function submitSupportTicket() { let msgElem = document.getElementById('user-support-msg'); let msg = msgElem ? msgElem.value.trim() : ""; if (!msg) return alert("Message empty!"); if (!currentShopID) return alert("Login first!"); if (db && navigator.onLine) { db.collection('support_tickets').add({ shopID: currentShopID, shopName: shopName, phone: waNumber, message: msg, timestamp: Date.now(), status: 'Pending' }).then(() => { alert("✅ সেন্ড হয়েছে!"); msgElem.value = ''; document.getElementById('userSupportModal').classList.add('hidden'); }); } else { alert("❌ ইন্টারনেট নেই!"); } }
function deleteTicket(ticketId) { if (confirm("মুছে ফেলতে চান?")) { db.collection('support_tickets').doc(ticketId).delete().then(() => { loadSupportTickets(); }); } }

function loadSecurityAndAuditLogs() { if (!db || !navigator.onLine) return; db.collection('security_alerts').orderBy('timestamp', 'desc').limit(15).get().then(snap => { let alertDiv = document.getElementById('admin-security-alerts'); if (!alertDiv) return; if (snap.empty) { alertDiv.innerHTML = '<p style="color:#10b981;">✅ কোনো অ্যালার্ট নেই।</p>'; } else { alertDiv.innerHTML = ''; snap.forEach(doc => { let d = doc.data(); alertDiv.innerHTML += `<div style="border-bottom: 1px solid #334155; padding: 8px 0;"><b style="color: #ef4444;">${d.shopID}</b> এ ভুল পাসওয়ার্ড: <span style="color:#f8fafc;">${d.attemptedPass}</span><br><small style="color: #94a3b8;">${d.time}</small></div>`; }); } }); db.collection('audit_logs').orderBy('deletedAt', 'desc').limit(15).get().then(snap => { let auditDiv = document.getElementById('admin-audit-logs'); if (!auditDiv) return; if (snap.empty) { auditDiv.innerHTML = '<p style="color:#10b981;">✅ কোনো ইনভয়েস ডিলিট করা হয়নি।</p>'; } else { auditDiv.innerHTML = ''; snap.forEach(doc => { let d = doc.data(); let dateStr = new Date(d.deletedAt).toLocaleString('en-US'); auditDiv.innerHTML += `<div style="border-bottom: 1px solid #334155; padding: 8px 0;"><b style="color: #38bdf8;">${d.shopID}</b> ডিলিট করেছে: <b style="color: #f8fafc;">${d.invoiceNo}</b> (৳${d.totalAmount})<br><small style="color: #94a3b8;">${dateStr}</small></div>`; }); } }); }

function toggleShopStatus(id, currentStatus) { if (confirm(`স্ট্যাটাস ${currentStatus ? 'Suspend' : 'Active'} করতে চান?`)) { db.collection('licenses').doc(id).update({ isActive: !currentStatus }).then(() => { loadMasterDatabase(); }); } }
function deleteAdminShop(id) { if (confirm("⚠️ সত্যিই ডিলিট করতে চান?")) { db.collection('licenses').doc(id).delete().then(() => { loadMasterDatabase(); }); } }
function generateLicense() { let shopIdInput = document.getElementById('new-shop-id'); let passInput = document.getElementById('new-shop-pass'); let daysInput = document.getElementById('custom-days'); let shopId = shopIdInput ? shopIdInput.value.toUpperCase().trim() : ""; let pass = passInput ? passInput.value.trim() : ""; let validity = daysInput ? parseInt(daysInput.value) : 30; if (!shopId || !pass || !validity) return alert("সব তথ্য দিন!"); let expiryDate = new Date(); expiryDate.setDate(expiryDate.getDate() + validity); db.collection('licenses').doc(shopId).set({ shopID: shopId, password: pass, validDays: validity, expiresAt: expiryDate.getTime(), isActive: true, createdAt: Date.now() }).then(() => { alert(`Success! 🎉\nLicense Key: ${shopId}\nPassword: ${pass}\nValidity: ${validity} Days`); loadMasterDatabase(); if (shopIdInput) shopIdInput.value = ''; if (passInput) passInput.value = '123456'; if (daysInput) daysInput.value = '30'; }).catch(error => { alert("❌ Error: " + error.message); }); }

// ============================================================================
// CRUD OPERATIONS (PRODUCTS & CUSTOMERS)
// ============================================================================
function openProductModal() { document.getElementById('editProdIndex').value = "-1"; document.getElementById('product-modal-title').innerHTML = '<i class="fa-solid fa-box-open"></i> Add Product'; document.getElementById('newProdName').value = ''; if (document.getElementById('newProdBarcode')) document.getElementById('newProdBarcode').value = ''; document.getElementById('newBuyPrice').value = ''; document.getElementById('newSellPrice').value = ''; document.getElementById('newStock').value = ''; if (document.getElementById('newProdUnit')) document.getElementById('newProdUnit').value = 'Pcs'; document.getElementById('img-preview').src = "https://via.placeholder.com/100?text=Upload"; document.getElementById('addProductModal').classList.remove('hidden'); }
function editProduct(name) { let p = productsDB.find(prod => prod.name === name); if (!p) return; document.getElementById('editProdIndex').value = name; document.getElementById('newProdName').value = p.name; if (document.getElementById('newProdBarcode')) document.getElementById('newProdBarcode').value = p.barcode || ''; document.getElementById('newBuyPrice').value = p.buy; document.getElementById('newSellPrice').value = p.sell; document.getElementById('newStock').value = p.stock; if (document.getElementById('newProdUnit')) document.getElementById('newProdUnit').value = p.unit || 'Pcs'; document.getElementById('img-preview').src = p.img && p.img.length > 50 ? p.img : "https://via.placeholder.com/100?text=Upload"; document.getElementById('addProductModal').classList.remove('hidden'); }
function saveNewProduct() { const name = sanitizeInput(document.getElementById('newProdName').value.trim()); const barcodeElem = document.getElementById('newProdBarcode'); let barcode = barcodeElem ? barcodeElem.value.trim() : ''; const buy = parseFloat(document.getElementById('newBuyPrice').value) || 0; const sell = parseFloat(document.getElementById('newSellPrice').value) || 0; const stock = parseFloat(document.getElementById('newStock').value); const unitElem = document.getElementById('newProdUnit'); const unit = unitElem ? unitElem.value : 'Pcs'; let imgData = document.getElementById('img-preview').src; if (imgData.includes('via.placeholder.com')) { imgData = ""; } if (!name || isNaN(stock) || isNaN(sell)) return alert("সব তথ্য দিন!"); 
    if (!barcode || barcode === '') { barcode = Math.floor(10000000 + Math.random() * 90000000).toString(); } 
    let editNameRef = document.getElementById('editProdIndex').value; 
    if (editNameRef === "-1" && !checkUsageLimit('product')) { document.getElementById('addProductModal').classList.add('hidden'); return showSubscriptionPlans(); }
    if (editNameRef !== "-1") { let p = productsDB.find(prod => prod.name === editNameRef); if (p) { p.name = name; p.barcode = barcode; p.buy = buy; p.sell = sell; p.stock = stock; p.unit = unit; p.img = imgData; } } else { productsDB.push({ name, barcode, stock, buy, sell, unit: unit, img: imgData, isTop: false }); } saveData(); document.getElementById('addProductModal').classList.add('hidden'); renderAllTables(); populateDropdowns(); }
function openCustomerModal() { document.getElementById('editCusIndex').value = "-1"; document.getElementById('cus-modal-title').innerText = "Add New Customer"; document.getElementById('newCusName').value = ''; document.getElementById('newCusPhone').value = ''; document.getElementById('newCusDue').value = '0'; document.getElementById('cus-img-preview').src = "https://via.placeholder.com/80?text=User"; document.getElementById('addCustomerModal').classList.remove('hidden'); }
function editCustomer(name) { let c = customersDB.find(cus => cus.name === name); if (!c) return; document.getElementById('editCusIndex').value = name; document.getElementById('cus-modal-title').innerText = "Edit: " + name; document.getElementById('newCusName').value = c.name; document.getElementById('newCusPhone').value = c.phone; document.getElementById('newCusDue').value = c.due; document.getElementById('cus-img-preview').src = c.img && c.img.length > 50 ? c.img : "https://via.placeholder.com/80?text=User"; document.getElementById('addCustomerModal').classList.remove('hidden'); }
function saveNewCustomer() { const name = sanitizeInput(document.getElementById('newCusName').value.trim()); const phone = sanitizeInput(document.getElementById('newCusPhone').value.trim()); const due = parseFloat(document.getElementById('newCusDue').value) || 0; let imgData = document.getElementById('cus-img-preview').src; if (imgData.includes('via.placeholder.com')) { imgData = ""; } if (!name || !phone) return alert("নাম ও ফোন দিন!"); let editIdx = document.getElementById('editCusIndex').value; if (editIdx !== "-1") { let c = customersDB.find(cus => cus.name === editIdx); if (c) { c.name = name; c.phone = phone; c.due = due; c.img = imgData; } } else { if (customersDB.find(c => c.name.toLowerCase() === name.toLowerCase())) return alert("এই নামে অলরেডি কাস্টমার আছে!"); customersDB.push({ name, phone, category: "Normal", due, limit: 5000, img: imgData }); } saveData(); document.getElementById('addCustomerModal').classList.add('hidden'); renderAllTables(); populateDropdowns(); }
function deleteCustomer(name) { if (confirm("কাস্টমার ডিলিট করবেন?")) { customersDB = customersDB.filter(c => c.name !== name); saveData(); renderAllTables(); populateDropdowns(); } }
function deleteProduct(name) { if (confirm("প্রোডাক্ট ডিলিট করবেন?")) { productsDB = productsDB.filter(p => p.name !== name); saveData(); renderAllTables(); populateDropdowns(); } }

// ============================================================================
// AMOUNT IN WORDS HELPER
// ============================================================================
function amountInWords(num) {
    const a = ['','One ','Two ','Three ','Four ', 'Five ','Six ','Seven ','Eight ','Nine ','Ten ','Eleven ','Twelve ','Thirteen ','Fourteen ','Fifteen ','Sixteen ','Seventeen ','Eighteen ','Nineteen '];
    const b = ['', '', 'Twenty','Thirty','Forty','Fifty', 'Sixty','Seventy','Eighty','Ninety'];
    if ((num = num.toString()).length > 9) return 'Overflow';
    let n = ('000000000' + num).substr(-9).match(/^(\d{2})(\d{2})(\d{2})(\d{1})(\d{2})$/);
    if (!n) return; let str = '';
    str += (n[1] != 0) ? (a[Number(n[1])] || b[n[1][0]] + ' ' + a[n[1][1]]) + 'Crore ' : '';
    str += (n[2] != 0) ? (a[Number(n[2])] || b[n[2][0]] + ' ' + a[n[2][1]]) + 'Lakh ' : '';
    str += (n[3] != 0) ? (a[Number(n[3])] || b[n[3][0]] + ' ' + a[n[3][1]]) + 'Thousand ' : '';
    str += (n[4] != 0) ? (a[Number(n[4])] || b[n[4][0]] + ' ' + a[n[4][1]]) + 'Hundred ' : '';
    str += (n[5] != 0) ? ((str != '') ? 'and ' : '') + (a[Number(n[5])] || b[n[5][0]] + ' ' + a[n[5][1]]) : '';
    return str.trim() ? str.trim() : 'Zero';
}

// ============================================================================
// BILLING, CART & RECYCLE BIN
// ============================================================================
function finalizeSale(action) {
    if (cartItems.length === 0) return alert("কার্ট খালি! কোনো প্রোডাক্ট সিলেক্ট করুন।");
    if (!checkUsageLimit('bill')) return showSubscriptionPlans();
    
    let grandTotal = parseFloat(document.getElementById('bill-grand-total').innerText.replace('Total: ৳ ', '')) || 0; 
    let paidAmt = parseFloat(document.getElementById('bill-paid').value) || 0; 
    let currentDueInput = parseFloat(document.getElementById('bill-due-amount').value) || 0; 
    let cusName = document.getElementById('cus-search-billing').value.trim() || "Walk-in"; 
    let invoiceNo = Math.floor(Math.random() * 90000 + 10000).toString(); 
    let dateObj = new Date(); 
    let date = dateObj.toLocaleString('en-US'); 
    
    let chk = document.getElementById('chk-prev-due'); 
    let pDueAddedToBill = (chk && chk.checked) ? currentCustomerDue : 0; 
    let actualPrevDue = currentCustomerDue || 0; 
    let discInput = document.getElementById('bill-discount'); 
    let discount = parseFloat(discInput ? discInput.value : 0) || 0;
    
    let customerObj = customersDB.find(c => c.name.toLowerCase() === cusName.toLowerCase()); 
    if (!customerObj && cusName.toLowerCase() !== "walk-in") { 
        customersDB.push({ name: cusName, phone: "N/A", category: "Normal", due: 0, limit: 5000, img: "" }); 
        customerObj = customersDB[customersDB.length - 1]; 
    }

    let todayBill = cartTotal - discount;
    let newCustomerDue = actualPrevDue;
    if (customerObj) {
        newCustomerDue = (customerObj.due - pDueAddedToBill) + currentDueInput;
        if (newCustomerDue < 0) newCustomerDue = 0;
    }

    let a4ItemsHtml = ''; 
    let thermalItemsHtml = '';
    let waItemsText = ``;
    cartItems.forEach((item, index) => { 
        let itemTotal = item.qty * item.price; 
        
        // A4 Row
        a4ItemsHtml += `<tr style="border-bottom: 1px solid #1e3a8a; color: #000;">
            <td style="border-right: 1px solid #1e3a8a; padding: 6px; text-align: center;">${index + 1}</td>
            <td style="border-right: 1px solid #1e3a8a; padding: 6px; text-align: left;">${item.name}</td>
            <td style="border-right: 1px solid #1e3a8a; padding: 6px; text-align: center;">${item.qty}</td>
            <td style="border-right: 1px solid #1e3a8a; padding: 6px; text-align: center;">${item.price}</td>
            <td style="padding: 6px; text-align: right;">${itemTotal.toFixed(2)}</td>
        </tr>`; 

        // Thermal Row
        thermalItemsHtml += `<tr style="border-bottom: 1px dotted #000; color:#000;">
            <td style="padding: 4px 0; text-align: left;">${item.name}<br><small>@৳${item.price}</small></td>
            <td style="text-align: center;">${item.qty}</td>
            <td style="text-align: right;">${itemTotal.toFixed(2)}</td>
        </tr>`;

        waItemsText += `▪ ${item.name} (${item.qty} x ${item.price}) = ৳${itemTotal.toFixed(2)}\n`; 
    }); 
    
    // Fill empty rows for A4 only
    let emptyRowsCount = 10 - cartItems.length;
    for(let i=0; i<emptyRowsCount; i++) {
        a4ItemsHtml += `<tr style="border-bottom: 1px solid #1e3a8a;">
            <td style="border-right: 1px solid #1e3a8a; padding: 12px;"></td><td style="border-right: 1px solid #1e3a8a;"></td>
            <td style="border-right: 1px solid #1e3a8a;"></td><td style="border-right: 1px solid #1e3a8a;"></td><td></td>
        </tr>`;
    }

    let waMessage = `*${shopName}*\n📅 ${dateObj.toLocaleDateString()}\n🧾 Inv: ${invoiceNo}\n👤 Customer: ${cusName}\n\n*-- আইটেমসমূহ --*\n${waItemsText}\n*Subtotal:* ৳${cartTotal.toFixed(2)}\n`; 
    if (discount > 0) waMessage += `*Discount:* -৳${discount.toFixed(2)}\n`; 
    waMessage += `-------------------\n*আজকের বিল:* ৳${todayBill.toFixed(2)}\n`;
    if (actualPrevDue > 0) { waMessage += `*আগের বাকি:* ৳${actualPrevDue.toFixed(2)}\n*সর্বমোট:* ৳${(todayBill+actualPrevDue).toFixed(2)}\n`; }
    waMessage += `*জমা:* ৳${paidAmt.toFixed(2)}\n-------------------\n*বর্তমান বাকি:* ৳${newCustomerDue.toFixed(2)}\n\nধন্যবাদ! আবার আসবেন।`;

    let totalBuyCost = 0; let savedItems = JSON.parse(JSON.stringify(cartItems)); 
    cartItems.forEach(i => { let p = productsDB.find(prod => prod.name === i.name); if (p) { p.stock -= i.qty; } totalBuyCost += (i.qty * (i.buyPrice || 0)); }); 
    let invoiceProfit = grandTotal - totalBuyCost;
    
    salesHistoryDB.unshift({ invoice: "INV-"+invoiceNo, date: date, rawDate: dateObj.getTime(), customer: cusName, total: grandTotal, paid: paidAmt, due: currentDueInput, profit: invoiceProfit, items: savedItems, pDue: pDueAddedToBill, discount: discount });
    if (customerObj) { customerObj.due = newCustomerDue; }
    saveData(); 
    
    if (action === 'print') { 
        let settingsObj = JSON.parse(localStorage.getItem(`pos_${currentShopID}_settings`) || "{}");
        let shopAddress = settingsObj.shopAddress || "ঠিকানা সেট করা হয়নি";
        let bismillah = settingsObj.invHeader || "বিসমিল্লাহির রাহমানির রাহিম";
        let invNote = settingsObj.invNote || "এখানে যাবতীয় সামগ্রী খুচরা ও পাইকারি বিক্রয় করা হয়।"; 
        let footerCondition = settingsObj.invFooter || "বিঃ দ্রঃ বিক্রীত মাল ফেরত নেওয়া হয় না। ধন্যবাদ, আবার আসবেন।";
        let phone2Display = settingsObj.phone2 ? ', ' + settingsObj.phone2 : '';
        let ownerName = localStorage.getItem(`pos_${currentShopID}_user_name`) || "প্রোঃ মালিক";
        
        let printSize = settingsObj.printSize || "a4";
        let showDueInReceipt = settingsObj.showDue !== false;
        
        let totalBillWithDue = todayBill + actualPrevDue;
        let totalInWords = amountInWords(Math.floor(totalBillWithDue)) + " Taka Only";
        
        let finalInvoiceHTML = "";

        if(printSize === 'a4') {
            finalInvoiceHTML = `
            <div style="font-family: 'Hind Siliguri', sans-serif; color: #1e3a8a; width: 100%; max-width: 800px; margin: 0 auto; padding: 20px; background: #fff;">
                <div style="text-align: center; margin-bottom: 10px;">
                    <p style="font-size: 15px; font-weight: bold; margin: 0;">${bismillah}</p>
                    <h1 style="font-size: 38px; font-weight: 900; margin: 5px 0; color: #1e3a8a; text-shadow: 1px 1px 0px #000;">${shopName}</h1>
                    <p style="font-size: 16px; font-weight: bold; margin: 5px 0; color: #000;">ঠিকানা: ${shopAddress}</p>
                    <p style="font-size: 16px; font-weight: bold; margin: 5px 0; color: #000;">মোবাইল: ${waNumber}${phone2Display}</p>
                    <p style="font-size: 14px; margin: 8px auto; padding: 5px 15px; border-radius: 20px; background: #1e3a8a; color: #fff; display: inline-block;">${invNote}</p>
                </div>
                
                <div style="display: flex; justify-content: space-between; font-size: 15px; font-weight: bold; margin-bottom: 5px;">
                    <div>নং- <span style="color: #000;">${invoiceNo}</span></div>
                    <div style="border: 1px solid #1e3a8a; padding: 2px 10px;">তারিখ: <span style="color: #000;">${dateObj.toLocaleDateString('bn-BD')}</span></div>
                </div>
                <div style="border: 1px solid #1e3a8a; display: flex; font-size: 15px; font-weight: bold; border-bottom: none;">
                    <div style="width: 70px; padding: 4px 10px; border-right: 1px solid #1e3a8a; background: rgba(30,58,138,0.05);">নাম</div>
                    <div style="flex: 1; padding: 4px 10px; color: #000;">${cusName}</div>
                </div>
                <div style="border: 1px solid #1e3a8a; display: flex; font-size: 15px; font-weight: bold; margin-bottom: 10px;">
                    <div style="width: 70px; padding: 4px 10px; border-right: 1px solid #1e3a8a; background: rgba(30,58,138,0.05);">ঠিকানা</div>
                    <div style="flex: 1; padding: 4px 10px; color: #000;">${customerObj && customerObj.phone !== "N/A" ? customerObj.phone : ""}</div>
                </div>
                
                <table style="width: 100%; border-collapse: collapse; border: 1px solid #1e3a8a; font-size: 15px;">
                    <thead>
                        <tr style="border-bottom: 1px solid #1e3a8a; background: rgba(30,58,138,0.05);">
                            <th style="border-right: 1px solid #1e3a8a; padding: 8px; width: 5%; text-align: center;">নং</th>
                            <th style="border-right: 1px solid #1e3a8a; padding: 8px; width: 45%; text-align: left;">মালের বিবরণ</th>
                            <th style="border-right: 1px solid #1e3a8a; padding: 8px; width: 15%; text-align: center;">পরিমাণ</th>
                            <th style="border-right: 1px solid #1e3a8a; padding: 8px; width: 15%; text-align: center;">দর</th>
                            <th style="padding: 8px; width: 20%; text-align: right;">টাকা</th>
                        </tr>
                    </thead>
                    <tbody>${a4ItemsHtml}</tbody>
                </table>
                
                <div style="display: flex; border: 1px solid #1e3a8a; border-top: none;">
                    <div style="flex: 65%; padding: 10px; border-right: 1px solid #1e3a8a; display: flex; flex-direction: column; justify-content: space-between;">
                        <div style="font-weight: bold; font-size: 15px; color: #1e3a8a;">
                            মোট টাকা (কথায়) : <span style="color: #000; text-transform: capitalize; border-bottom: 1px dotted #000;">${totalInWords}</span>
                        </div>
                        <div style="font-size: 13px; font-weight: bold; margin-top: 20px; color: #1e3a8a;">${footerCondition}</div>
                    </div>
                    <div style="flex: 35%; font-weight: bold; font-size: 15px; color: #1e3a8a;">
                        <div style="display: flex; border-bottom: 1px solid #1e3a8a;">
                            <div style="width: 50%; padding: 6px 10px; border-right: 1px solid #1e3a8a; text-align: right;">মোট বিল -</div>
                            <div style="width: 50%; padding: 6px 10px; text-align: right; color: #000;">${todayBill.toFixed(2)}</div>
                        </div>
                        ${showDueInReceipt && actualPrevDue > 0 ? `
                        <div style="display: flex; border-bottom: 1px solid #1e3a8a;">
                            <div style="width: 50%; padding: 6px 10px; border-right: 1px solid #1e3a8a; text-align: right;">আগের বাকী -</div>
                            <div style="width: 50%; padding: 6px 10px; text-align: right; color: #000;">${actualPrevDue.toFixed(2)}</div>
                        </div>
                        <div style="display: flex; border-bottom: 1px solid #1e3a8a; background: rgba(30,58,138,0.05);">
                            <div style="width: 50%; padding: 6px 10px; border-right: 1px solid #1e3a8a; text-align: right;">সর্বমোট -</div>
                            <div style="width: 50%; padding: 6px 10px; text-align: right; color: #000;">${totalBillWithDue.toFixed(2)}</div>
                        </div>` : ''}
                        <div style="display: flex; border-bottom: 1px solid #1e3a8a;">
                            <div style="width: 50%; padding: 6px 10px; border-right: 1px solid #1e3a8a; text-align: right;">জমা -</div>
                            <div style="width: 50%; padding: 6px 10px; text-align: right; color: #000;">${paidAmt.toFixed(2)}</div>
                        </div>
                        <div style="display: flex;">
                            <div style="width: 50%; padding: 6px 10px; border-right: 1px solid #1e3a8a; text-align: right;">বর্তমান বাকী -</div>
                            <div style="width: 50%; padding: 6px 10px; text-align: right; color: #dc2626;">${newCustomerDue.toFixed(2)}</div>
                        </div>
                    </div>
                </div>
                
                <div style="display: flex; justify-content: space-between; margin-top: 60px; padding: 0 10px; font-weight: bold; font-size: 15px;">
                    <div style="border-top: 1px dashed #1e3a8a; padding-top: 5px; width: 150px; text-align: center;">ক্রেতার স্বাক্ষর</div>
                    <div style="border-top: 1px dashed #1e3a8a; padding-top: 5px; width: 150px; text-align: center;">বিক্রেতার স্বাক্ষর</div>
                </div>
            </div>`;
        } else {
            finalInvoiceHTML = `
            <div style="font-family: 'Hind Siliguri', Arial, sans-serif; color: #000; width: 300px; margin: 0 auto; padding: 10px;">
                <div style="text-align:center; border-bottom: 1px dashed #000; padding-bottom: 10px; margin-bottom: 10px;">
                    <p style="font-size: 12px; margin: 0;">${bismillah}</p>
                    <h2 style="font-size: 24px; font-weight: 800; margin: 5px 0;">${shopName}</h2>
                    <p style="font-size: 12px; margin: 2px 0;">${shopAddress}</p>
                    <p style="font-size: 12px; margin: 2px 0;">Mob: ${waNumber}${phone2Display}</p>
                    <p style="font-size: 11px; margin: 3px 0; background:#000; color:#fff; display:inline-block; padding: 2px 5px; border-radius:4px;">${invNote}</p>
                </div>
                <div style="font-size:12px; margin-bottom: 10px; border-bottom: 1px dashed #000; padding-bottom: 5px;">
                    <b>Inv:</b> ${invoiceNo}<br>
                    <b>Date:</b> ${dateObj.toLocaleString('en-US', {hour12:true})}<br>
                    <b>Name:</b> ${cusName}
                </div>
                <table style="width:100%; border-collapse: collapse; font-size: 12px; margin-bottom: 10px;">
                    <tr style="border-bottom: 1px solid #000;">
                        <th style="text-align:left; padding: 4px 0;">Item</th>
                        <th style="text-align:center; padding: 4px 0;">Qty</th>
                        <th style="text-align:right; padding: 4px 0;">Total</th>
                    </tr>
                    ${thermalItemsHtml}
                </table>
                <div style="text-align:right; font-size:13px; margin-top: 10px; border-bottom: 1px dashed #000; padding-bottom: 5px;">
                    <p style="margin:2px 0;">Subtotal: ৳${cartTotal.toFixed(2)}</p>
                    ${discount > 0 ? `<p style="margin:2px 0;">Discount: -৳${discount.toFixed(2)}</p>` : ''}
                    <h3 style="font-size: 15px; margin: 5px 0;">Total Bill: ৳${todayBill.toFixed(2)}</h3>
                    <p style="margin:2px 0;">Paid: ৳${paidAmt.toFixed(2)}</p>
                    <p style="margin:2px 0; font-weight:bold;">Today's Due: ৳${(todayBill - paidAmt > 0 ? todayBill - paidAmt : 0).toFixed(2)}</p>
                </div>
                ${showDueInReceipt && actualPrevDue > 0 ? `
                <div style="text-align:right; font-size:14px; margin-top: 5px; padding-bottom: 5px; border-bottom: 1px dashed #000;">
                    <p style="margin:2px 0; color:#ef4444;">Prev Due: ৳${actualPrevDue.toFixed(2)}</p>
                    <h3 style="font-size: 16px; margin: 5px 0;">Net Due: ৳${newCustomerDue.toFixed(2)}</h3>
                </div>` : ''}
                <div style="text-align:center; margin-top:15px; font-size:11px;">
                    ${footerCondition}
                </div>
            </div>`;
        }
        
        printHTML(finalInvoiceHTML); 
        sendAutoSMS(customerObj ? customerObj.phone : "", cusName, grandTotal);
        setTimeout(resetBillingPage, 1000); 
    } else if (action === 'whatsapp') { 
        let phone = customerObj ? customerObj.phone : ""; 
        if (!phone || phone === "N/A") alert("কাস্টমারের নম্বর নেই! শুধু সেভ করা হচ্ছে।"); 
        else window.open(`https://wa.me/${phone.startsWith('0') ? '88' + phone : phone}?text=${encodeURIComponent(waMessage)}`, '_blank'); 
        sendAutoSMS(phone, cusName, grandTotal);
        resetBillingPage();
    } else { 
        sendAutoSMS(customerObj ? customerObj.phone : "", cusName, grandTotal);
        alert(`✅ বিল সেভ হয়েছে!`); resetBillingPage(); 
    }
}

function viewInvoice(invNo) { 
    let sale = salesHistoryDB.find(s => s.invoice === invNo); 
    if (!sale) return alert("Invoice not found!"); 
    
    let a4ItemsHtml = ''; 
    let thermalItemsHtml = '';
    let cartSubTotal = 0; 
    
    if (sale.items && sale.items.length > 0) { 
        sale.items.forEach((item, index) => { 
            let itemTotal = item.qty * item.price; 
            cartSubTotal += itemTotal; 
            
            a4ItemsHtml += `<tr style="border-bottom: 1px solid #1e3a8a; color: #000;">
                <td style="border-right: 1px solid #1e3a8a; padding: 6px; text-align: center;">${index + 1}</td>
                <td style="border-right: 1px solid #1e3a8a; padding: 6px; text-align: left;">${item.name}</td>
                <td style="border-right: 1px solid #1e3a8a; padding: 6px; text-align: center;">${item.qty}</td>
                <td style="border-right: 1px solid #1e3a8a; padding: 6px; text-align: center;">${item.price}</td>
                <td style="padding: 6px; text-align: right;">${itemTotal.toFixed(2)}</td>
            </tr>`; 

            thermalItemsHtml += `<tr style="border-bottom: 1px dotted #000; color:#000;">
                <td style="padding: 4px 0; text-align: left;">${item.name}<br><small>@৳${item.price}</small></td>
                <td style="text-align: center;">${item.qty}</td>
                <td style="text-align: right;">${itemTotal.toFixed(2)}</td>
            </tr>`;
        }); 
    } else { 
        a4ItemsHtml += `<tr><td colspan="5" style="text-align:center; padding:10px; color:#000;">পুরানো বিলের আইটেম ডিটেইলস সেভ করা নেই।</td></tr>`; 
        thermalItemsHtml += `<tr><td colspan="3" style="text-align:center; padding:10px; color:#000;">No items saved.</td></tr>`;
        cartSubTotal = sale.total; 
    } 
    
    let emptyRowsCount = 10 - (sale.items ? sale.items.length : 0);
    for(let i=0; i<emptyRowsCount; i++) {
        a4ItemsHtml += `<tr style="border-bottom: 1px solid #1e3a8a;">
            <td style="border-right: 1px solid #1e3a8a; padding: 12px;"></td><td style="border-right: 1px solid #1e3a8a;"></td>
            <td style="border-right: 1px solid #1e3a8a;"></td><td style="border-right: 1px solid #1e3a8a;"></td><td></td>
        </tr>`;
    }
    
    let pDue = sale.pDue || 0; 
    let discount = sale.discount || 0; 
    let todayBill = cartSubTotal - discount;
    let totalBillWithDue = todayBill + pDue;
    let finalDue = (totalBillWithDue - sale.paid).toFixed(2);
    let totalInWords = amountInWords(Math.floor(totalBillWithDue)) + " Taka Only";
    
    let settingsObj = JSON.parse(localStorage.getItem(`pos_${currentShopID}_settings`) || "{}");
    let shopAddress = settingsObj.shopAddress || "ঠিকানা সেট করা হয়নি";
    let bismillah = settingsObj.invHeader || "বিসমিল্লাহির রাহমানির রাহিম";
    let invNote = settingsObj.invNote || "এখানে যাবতীয় সামগ্রী খুচরা ও পাইকারি বিক্রয় করা হয়।"; 
    let footerCondition = settingsObj.invFooter || "বিঃ দ্রঃ বিক্রীত মাল ফেরত নেওয়া হয় না। ধন্যবাদ, আবার আসবেন।";
    let phone2Display = settingsObj.phone2 ? ', ' + settingsObj.phone2 : '';
    let ownerName = localStorage.getItem(`pos_${currentShopID}_user_name`) || "প্রোঃ মালিক";
    let printSize = settingsObj.printSize || "a4";
    let showDueInReceipt = settingsObj.showDue !== false;
    
    let finalInvoiceHTML = "";

    if (printSize === 'a4') {
        finalInvoiceHTML = `
        <div style="font-family: 'Hind Siliguri', sans-serif; color: #1e3a8a; width: 100%; max-width: 800px; margin: 0 auto; padding: 20px; background: #fff;">
            <div style="text-align: center; margin-bottom: 10px;">
                <p style="font-size: 15px; font-weight: bold; margin: 0;">${bismillah}</p>
                <h1 style="font-size: 38px; font-weight: 900; margin: 5px 0; color: #1e3a8a; text-shadow: 1px 1px 0px #000;">${shopName}</h1>
                <p style="font-size: 16px; font-weight: bold; margin: 5px 0; color: #000;">ঠিকানা: ${shopAddress}</p>
                <p style="font-size: 16px; font-weight: bold; margin: 5px 0; color: #000;">মোবাইল: ${waNumber}${phone2Display}</p>
                <p style="font-size: 14px; margin: 8px auto; padding: 5px 15px; border-radius: 20px; background: #1e3a8a; color: #fff; display: inline-block;">${invNote}</p>
            </div>
            
            <div style="display: flex; justify-content: space-between; font-size: 15px; font-weight: bold; margin-bottom: 5px;">
                <div>নং- <span style="color: #000;">${sale.invoice.replace('INV-', '')}</span></div>
                <div style="border: 1px solid #1e3a8a; padding: 2px 10px;">তারিখ: <span style="color: #000;">${sale.date.split(',')[0]}</span></div>
            </div>
            <div style="border: 1px solid #1e3a8a; display: flex; font-size: 15px; font-weight: bold; border-bottom: none;">
                <div style="width: 70px; padding: 4px 10px; border-right: 1px solid #1e3a8a; background: rgba(30,58,138,0.05);">নাম</div>
                <div style="flex: 1; padding: 4px 10px; color: #000;">${sale.customer}</div>
            </div>
            <div style="border: 1px solid #1e3a8a; display: flex; font-size: 15px; font-weight: bold; margin-bottom: 10px;">
                <div style="width: 70px; padding: 4px 10px; border-right: 1px solid #1e3a8a; background: rgba(30,58,138,0.05);">ঠিকানা</div>
                <div style="flex: 1; padding: 4px 10px; color: #000;"></div>
            </div>
            
            <table style="width: 100%; border-collapse: collapse; border: 1px solid #1e3a8a; font-size: 15px;">
                <thead>
                    <tr style="border-bottom: 1px solid #1e3a8a; background: rgba(30,58,138,0.05);">
                        <th style="border-right: 1px solid #1e3a8a; padding: 8px; width: 5%; text-align: center;">নং</th>
                        <th style="border-right: 1px solid #1e3a8a; padding: 8px; width: 45%; text-align: left;">মালের বিবরণ</th>
                        <th style="border-right: 1px solid #1e3a8a; padding: 8px; width: 15%; text-align: center;">পরিমাণ</th>
                        <th style="border-right: 1px solid #1e3a8a; padding: 8px; width: 15%; text-align: center;">দর</th>
                        <th style="padding: 8px; width: 20%; text-align: right;">টাকা</th>
                    </tr>
                </thead>
                <tbody>${a4ItemsHtml}</tbody>
            </table>
            
            <div style="display: flex; border: 1px solid #1e3a8a; border-top: none;">
                <div style="flex: 65%; padding: 10px; border-right: 1px solid #1e3a8a; display: flex; flex-direction: column; justify-content: space-between;">
                    <div style="font-weight: bold; font-size: 15px; color: #1e3a8a;">
                        মোট টাকা (কথায়) : <span style="color: #000; text-transform: capitalize; border-bottom: 1px dotted #000;">${totalInWords}</span>
                    </div>
                    <div style="font-size: 13px; font-weight: bold; margin-top: 20px; color: #1e3a8a;">${footerCondition}</div>
                </div>
                <div style="flex: 35%; font-weight: bold; font-size: 15px; color: #1e3a8a;">
                    <div style="display: flex; border-bottom: 1px solid #1e3a8a;">
                        <div style="width: 50%; padding: 6px 10px; border-right: 1px solid #1e3a8a; text-align: right;">মোট বিল -</div>
                        <div style="width: 50%; padding: 6px 10px; text-align: right; color: #000;">${todayBill.toFixed(2)}</div>
                    </div>
                    ${showDueInReceipt && pDue > 0 ? `
                    <div style="display: flex; border-bottom: 1px solid #1e3a8a;">
                        <div style="width: 50%; padding: 6px 10px; border-right: 1px solid #1e3a8a; text-align: right;">আগের বাকী -</div>
                        <div style="width: 50%; padding: 6px 10px; text-align: right; color: #000;">${pDue.toFixed(2)}</div>
                    </div>
                    <div style="display: flex; border-bottom: 1px solid #1e3a8a; background: rgba(30,58,138,0.05);">
                        <div style="width: 50%; padding: 6px 10px; border-right: 1px solid #1e3a8a; text-align: right;">সর্বমোট -</div>
                        <div style="width: 50%; padding: 6px 10px; text-align: right; color: #000;">${totalBillWithDue.toFixed(2)}</div>
                    </div>` : ''}
                    <div style="display: flex; border-bottom: 1px solid #1e3a8a;">
                        <div style="width: 50%; padding: 6px 10px; border-right: 1px solid #1e3a8a; text-align: right;">জমা -</div>
                        <div style="width: 50%; padding: 6px 10px; text-align: right; color: #000;">${sale.paid.toFixed(2)}</div>
                    </div>
                    <div style="display: flex;">
                        <div style="width: 50%; padding: 6px 10px; border-right: 1px solid #1e3a8a; text-align: right;">বর্তমান বাকী -</div>
                        <div style="width: 50%; padding: 6px 10px; text-align: right; color: #dc2626;">${finalDue}</div>
                    </div>
                </div>
            </div>
            
            <div style="display: flex; justify-content: space-between; margin-top: 60px; padding: 0 10px; font-weight: bold; font-size: 15px;">
                <div style="border-top: 1px dashed #1e3a8a; padding-top: 5px; width: 150px; text-align: center;">ক্রেতার স্বাক্ষর</div>
                <div style="border-top: 1px dashed #1e3a8a; padding-top: 5px; width: 150px; text-align: center;">বিক্রেতার স্বাক্ষর</div>
            </div>
        </div>`;
    } else {
        finalInvoiceHTML = `
        <div style="font-family: 'Hind Siliguri', Arial, sans-serif; color: #000; width: 300px; margin: 0 auto; padding: 10px;">
            <div style="text-align:center; border-bottom: 1px dashed #000; padding-bottom: 10px; margin-bottom: 10px;">
                <p style="font-size: 12px; margin: 0;">${bismillah}</p>
                <h2 style="font-size: 24px; font-weight: 800; margin: 5px 0;">${shopName}</h2>
                <p style="font-size: 12px; margin: 2px 0;">${shopAddress}</p>
                <p style="font-size: 12px; margin: 2px 0;">Mob: ${waNumber}${phone2Display}</p>
                <p style="font-size: 11px; margin: 3px 0; background:#000; color:#fff; display:inline-block; padding: 2px 5px; border-radius:4px;">${invNote}</p>
            </div>
            <div style="font-size:12px; margin-bottom: 10px; border-bottom: 1px dashed #000; padding-bottom: 5px;">
                <b>Inv:</b> ${sale.invoice}<br>
                <b>Date:</b> ${sale.date.split(',')[0]}<br>
                <b>Name:</b> ${sale.customer}
            </div>
            <table style="width:100%; border-collapse: collapse; font-size: 12px; margin-bottom: 10px;">
                <tr style="border-bottom: 1px solid #000;">
                    <th style="text-align:left; padding: 4px 0;">Item</th>
                    <th style="text-align:center; padding: 4px 0;">Qty</th>
                    <th style="text-align:right; padding: 4px 0;">Total</th>
                </tr>
                ${thermalItemsHtml}
            </table>
            <div style="text-align:right; font-size:13px; margin-top: 10px; border-bottom: 1px dashed #000; padding-bottom: 5px;">
                <p style="margin:2px 0;">Subtotal: ৳${cartSubTotal.toFixed(2)}</p>
                ${discount > 0 ? `<p style="margin:2px 0;">Discount: -৳${discount.toFixed(2)}</p>` : ''}
                <h3 style="font-size: 15px; margin: 5px 0;">Total Bill: ৳${todayBill.toFixed(2)}</h3>
                <p style="margin:2px 0;">Paid: ৳${sale.paid.toFixed(2)}</p>
                <p style="margin:2px 0; font-weight:bold;">Today's Due: ৳${(todayBill - sale.paid > 0 ? todayBill - sale.paid : 0).toFixed(2)}</p>
            </div>
            ${showDueInReceipt && pDue > 0 ? `
            <div style="text-align:right; font-size:14px; margin-top: 5px; padding-bottom: 5px; border-bottom: 1px dashed #000;">
                <p style="margin:2px 0; color:#ef4444;">Prev Due: ৳${pDue.toFixed(2)}</p>
                <h3 style="font-size: 16px; margin: 5px 0;">Net Due: ৳${totalBillWithDue.toFixed(2)}</h3>
            </div>` : ''}
            <div style="text-align:center; margin-top:15px; font-size:11px;">
                ${footerCondition}
            </div>
        </div>`;
    }
    
    document.getElementById('reprint-invoice-area').innerHTML = finalInvoiceHTML;
    document.getElementById('invoiceModal').classList.remove('hidden'); 
}

function renderSalesHistory(filterCus = "All") { const tbody = document.getElementById('sales-history-body'); if (!tbody) return; let tS = 0; let tP = 0; let tD = 0; let html = ''; let lastDate = ''; let todayStr = new Date().toLocaleDateString('en-US'); let sortedSales = [...salesHistoryDB].sort((a, b) => new Date(b.rawDate || b.date) - new Date(a.rawDate || a.date)); sortedSales.forEach(s => { if (filterCus === "All" || s.customer === filterCus) { tS += s.total; tP += s.paid; tD += s.due; let sDate = s.date.split(',')[0].trim(); let timeStr = s.date.split(',')[1] ? s.date.split(',')[1].trim() : ''; if (sDate !== lastDate) { let displayDate = (sDate === todayStr) ? `আজকের সেল (Today)` : `তারিখ: ${sDate}`; html += `<tr style="background: #e0f2fe; color: #000; border-top: 2px solid #000;"><td colspan="7" style="padding: 10px; font-size: 15px;"><b><i class="fa-solid fa-calendar-day"></i> ${displayDate}</b></td></tr>`; lastDate = sDate; } html += `<tr><td style="color:#000;"><b>${s.invoice}</b><br><small style="color:#000; font-weight:bold;">${timeStr}</small></td><td style="color:#000; font-weight:bold;">${sDate}</td><td style="color:#000;"><b>${s.customer}</b></td><td style="font-weight:bold; color:#000;">৳ ${s.total.toFixed(2)}</td><td style="color:#059669; font-weight:bold;">৳ ${s.paid.toFixed(2)}</td><td style="color:#dc2626; font-weight:bold;">৳ ${s.due.toFixed(2)}</td><td class="no-print" style="display:flex; gap:5px;"><button class="btn btn-primary btn-small" onclick="viewInvoice('${s.invoice}')"><i class="fa-solid fa-eye"></i></button><button class="btn btn-danger btn-small" onclick="deleteInvoice('${s.invoice}')"><i class="fa-solid fa-trash"></i></button></td></tr>`; } }); tbody.innerHTML = html || `<tr><td colspan="7" style="text-align:center; padding:20px; color:#000; font-weight:bold;">কোনো সেলস ডাটা নেই!</td></tr>`; let fts = document.getElementById('filter-total-sell'); if (fts) fts.innerText = `৳ ${tS.toFixed(2)}`; let ftp = document.getElementById('filter-total-paid'); if (ftp) ftp.innerText = `৳ ${tP.toFixed(2)}`; let ftd = document.getElementById('filter-total-due'); if (ftd) ftd.innerText = `৳ ${tD.toFixed(2)}`; }
function filterSalesHistory() { let sel = document.getElementById('sales-customer-filter'); if (sel) { renderSalesHistory(sel.value); } }
function viewCustomerLedger(name) { activeLedgerCus = name; let c = customersDB.find(cus => cus.name === name); if (!c) return; document.getElementById('history-cus-name').innerText = c.name; document.getElementById('ledger-tot-due').innerText = `৳ ${c.due.toFixed(2)}`; let tbody = document.getElementById('history-list-body'); tbody.innerHTML = ''; let totalBuy = 0; let combinedHistory = []; salesHistoryDB.forEach(s => { if (s.customer === name) { totalBuy += s.total; combinedHistory.push({ type: 'sale', time: s.rawDate || new Date(s.date).getTime(), dateStr: s.date.split(',')[0], invoice: s.invoice, totalBill: s.total, dueAdded: s.due }); } }); dueCollectionHistoryDB.forEach(col => { if (col.customer === name) { combinedHistory.push({ type: 'payment', time: col.rawDate || new Date(col.date).getTime(), dateStr: col.date.split(',')[0] || col.date, amount: col.amount }); } }); combinedHistory.sort((a, b) => b.time - a.time); if (combinedHistory.length === 0) { tbody.innerHTML = '<tr><td colspan="3" style="text-align:center; padding:15px; color:#000;">কোনো লেনদেনের হিস্ট্রি নেই!</td></tr>'; } else { combinedHistory.forEach(item => { if (item.type === 'sale') { let dueText = item.dueAdded > 0 ? `<br><small style="color:#ef4444;">বাকি যোগ: ৳${item.dueAdded.toFixed(2)}</small>` : `<br><small style="color:#059669;">Full Paid</small>`; tbody.innerHTML += `<tr style="border-bottom: 1px solid #cbd5e1;"><td>${item.dateStr}</td><td style="color:#000; font-weight:bold;">Bill (${item.invoice})${dueText}</td><td style="color:#ef4444; font-weight:bold;">- ৳${item.totalBill.toFixed(2)}</td></tr>`; } else { tbody.innerHTML += `<tr style="border-bottom: 1px solid #cbd5e1; background: #ecfdf5;"><td>${item.dateStr}</td><td style="color:#059669; font-weight:bold;"><i class="fa-solid fa-hand-holding-dollar"></i> পেমেন্ট রিসিভ</td><td style="color:#059669; font-weight:bold;">+ ৳${item.amount.toFixed(2)}</td></tr>`; } }); } document.getElementById('ledger-tot-buy').innerText = `৳ ${totalBuy.toFixed(2)}`; document.getElementById('historyModal').classList.remove('hidden'); }
function receiveDuePrompt() { let amt = parseFloat(prompt(`কত টাকা রিসিভ করছেন?`)); if (amt > 0) { let c = customersDB.find(cus => cus.name === activeLedgerCus); c.due = Math.max(0, c.due - amt); dueCollectionHistoryDB.unshift({ date: new Date().toLocaleString(), rawDate: new Date().getTime(), customer: activeLedgerCus, amount: amt }); saveData(); alert("Payment Received!"); viewCustomerLedger(activeLedgerCus); renderAllTables(); switchDashboardView('daily'); } }
function renderDueTable() { const tbody = document.getElementById('due-list-body'); if (!tbody) return; let searchInput = document.getElementById('due-search'); let searchKeyword = searchInput ? searchInput.value.toLowerCase() : ""; let sortSelect = document.getElementById('due-sort'); let sortType = sortSelect ? sortSelect.value : "high"; let debtors = [...customersDB].filter(c => c.name.toLowerCase().includes(searchKeyword) || c.phone.includes(searchKeyword)); if (sortType === 'high' || sortType === 'old') { debtors.sort((a, b) => b.due - a.due); } else if (sortType === 'name') { debtors.sort((a, b) => a.name.localeCompare(b.name, undefined, {numeric: true})); } tbody.innerHTML = ''; let totalDue = 0; let actualDebtorsCount = 0; debtors.forEach(c => { totalDue += c.due; if (c.due > 0) actualDebtorsCount++; let dueColor = c.due > 0 ? '#dc2626' : '#059669'; tbody.innerHTML += `<tr><td onclick="viewCustomerLedger('${c.name}')" style="cursor:pointer; color:#000;"><b>${c.name}</b><br><small style="color:#000; font-weight:bold;">${c.phone}</small></td><td style="color:#000; font-weight:bold; font-size: 13px;">View Ledger</td><td style="color:${dueColor}; font-weight:bold; font-size:16px;">৳ ${c.due.toFixed(2)}</td><td class="no-print" style="text-align: center;"><button class="btn btn-warning btn-small" onclick="viewCustomerLedger('${c.name}')">History</button></td></tr>`; }); let tmd = document.getElementById('total-market-due-display'); if (tmd) tmd.innerText = `৳ ${totalDue.toFixed(2)}`; let tdd = document.getElementById('total-debtors-display'); if (tdd) tdd.innerText = `${actualDebtorsCount} জন`; }
function switchCostTab(type) { currentCostTab = type; let bD = document.getElementById('btn-daily-cost'); if (bD) bD.classList.replace(type === 'daily' ? 'btn-outline' : 'btn-primary', type === 'daily' ? 'btn-primary' : 'btn-outline'); let bM = document.getElementById('btn-monthly-cost'); if (bM) bM.classList.replace(type === 'monthly' ? 'btn-outline' : 'btn-primary', type === 'monthly' ? 'btn-primary' : 'btn-outline'); let eD = document.getElementById('exp-cat-daily'); if (eD) eD.classList.toggle('hidden', type !== 'daily'); let eM = document.getElementById('exp-cat-monthly'); if (eM) eM.classList.toggle('hidden', type !== 'monthly'); updateCostUI(); }
function saveCategory() { let catName = document.getElementById('newCatName').value; if (!catName) return; let t = currentCostTab === 'daily' ? document.getElementById('exp-cat-daily') : document.getElementById('exp-cat-monthly'); let opt = document.createElement('option'); opt.text = catName; t.add(opt); t.value = catName; document.getElementById('addCatModal').classList.add('hidden'); }
function addExpense() { let dCat = document.getElementById('exp-cat-daily'); let mCat = document.getElementById('exp-cat-monthly'); const cat = currentCostTab === 'daily' ? (dCat ? dCat.value : 'Other') : (mCat ? mCat.value : 'Other'); const amount = parseFloat(document.getElementById('exp-amount').value) || 0; if (amount === 0) return alert("টাকা দিন!"); expensesDB.unshift({ id: Date.now(), type: currentCostTab, cat: cat, amount: amount, date: new Date().toLocaleString('en-US'), rawDate: new Date().getTime() }); saveData(); updateCostUI(); switchDashboardView('daily'); document.getElementById('exp-amount').value = ''; document.getElementById('exp-note').value = ''; }
function deleteExpense(id) { expensesDB = expensesDB.filter(e => e.id !== id); saveData(); updateCostUI(); switchDashboardView('daily'); }
function updateCostUI() { const costList = document.getElementById('exp-list-body'); if (!costList) return; costList.innerHTML = ''; let total = 0; expensesDB.filter(e => e.type === currentCostTab).forEach(e => { total += e.amount; costList.innerHTML += `<tr><td style="color:#000; font-weight:bold;">${e.cat} <small>(${e.date})</small></td><td style="color:#dc2626; font-weight:bold;">৳ ${e.amount.toFixed(2)}</td><td><button class="btn btn-danger btn-small" onclick="deleteExpense(${e.id})">X</button></td></tr>`; }); let ted = document.getElementById('total-exp-display'); if (ted) ted.innerText = `৳ ${total.toFixed(2)}`; }
function renderHistoricalReport() { let filterElem = document.getElementById('history-filter-type'); const filterType = filterElem ? filterElem.value : 'monthly'; const tbody = document.getElementById('historical-report-body'); if (!tbody) return; let reportData = {}; const getFormatKey = (dateStr, rawDate) => { let d = rawDate ? new Date(rawDate) : new Date(dateStr); if (filterType === 'daily') return d.toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' }); if (filterType === 'monthly') return d.toLocaleString('en-US', { month: 'long', year: 'numeric' }); if (filterType === 'yearly') return d.getFullYear().toString(); return d.toLocaleDateString('en-US'); }; const initOrAdd = (key) => { if (!reportData[key]) { reportData[key] = { sell: 0, cost: 0, newDue: 0, dueCol: 0, profit: 0, timestamp: 0 }; } }; salesHistoryDB.forEach(s => { let key = getFormatKey(s.date, s.rawDate); initOrAdd(key); reportData[key].sell += s.total; reportData[key].newDue += s.due; let profit = s.profit !== undefined ? s.profit : (s.total * 0.15); reportData[key].profit += profit; reportData[key].timestamp = s.rawDate || new Date(s.date).getTime(); }); expensesDB.forEach(e => { let key = getFormatKey(e.date, e.rawDate); initOrAdd(key); reportData[key].cost += e.amount; reportData[key].timestamp = Math.max(reportData[key].timestamp, (e.rawDate || new Date(e.date).getTime())); }); dueCollectionHistoryDB.forEach(c => { let key = getFormatKey(c.date, c.rawDate); initOrAdd(key); reportData[key].dueCol += c.amount; reportData[key].timestamp = Math.max(reportData[key].timestamp, (c.rawDate || new Date(c.date).getTime())); }); let reportArray = Object.keys(reportData).map(k => ({ label: k, ...reportData[k] })); reportArray.sort((a, b) => b.timestamp - a.timestamp); tbody.innerHTML = ''; if (reportArray.length === 0) { tbody.innerHTML = '<tr><td colspan="6" style="text-align:center; padding: 15px; color: #000; font-weight:bold;">কোনো রিপোর্ট ডাটা পাওয়া যায়নি!</td></tr>'; return; } reportArray.forEach(item => { let netProfit = item.profit - item.cost; let profitColor = netProfit >= 0 ? '#059669' : '#dc2626'; tbody.innerHTML += `<tr style="border-bottom: 1px solid #cbd5e1;"><td style="color:#000; font-weight:bold;">${item.label}</td><td style="color:#3b82f6; font-weight:bold;">৳ ${item.sell.toFixed(2)}</td><td style="color:#dc2626; font-weight:bold;">৳ ${item.cost.toFixed(2)}</td><td style="color:#f59e0b; font-weight:bold;">৳ ${item.newDue.toFixed(2)}</td><td style="color:#059669; font-weight:bold;">৳ ${item.dueCol.toFixed(2)}</td><td style="color:${profitColor}; font-weight:bold; background: #f8fafc;">৳ ${netProfit.toFixed(2)}</td></tr>`; }); }
function renderFullAnalytics() { let ttp = document.getElementById('stat-tot-prod'); if (ttp) ttp.innerText = productsDB.length; let ttc = document.getElementById('stat-tot-cus'); if (ttc) ttc.innerText = customersDB.length; let totDue = customersDB.reduce((sum, cus) => sum + cus.due, 0); let std = document.getElementById('stat-tot-due'); if (std) std.innerText = `৳ ${totDue.toFixed(2)}`; let totSale = salesHistoryDB.reduce((sum, sale) => sum + sale.total, 0); let sts = document.getElementById('stat-tot-sale'); if (sts) sts.innerText = `৳ ${totSale.toFixed(2)}`; let totalInvestment = productsDB.reduce((sum, p) => sum + (p.buy * (p.stock > 0 ? p.stock : 0)), 0); let sti = document.getElementById('stat-tot-invest'); if (sti) sti.innerText = `৳ ${totalInvestment.toFixed(2)}`; let trendBox = document.getElementById('price-trend-dashboard'); if (!trendBox) { let printArea = document.getElementById('analytics-print-area'); if (printArea) { let trDiv = document.createElement('div'); trDiv.innerHTML = `<div style="background: #ffffff; padding: 20px; border-radius: 10px; margin-top: 20px; box-shadow: 0 4px 6px rgba(0,0,0,0.05); border: 2px solid #000;"><h3 style="margin-bottom: 15px; color: #000; font-size: 18px; font-weight:bold;"><i class="fa-solid fa-chart-line"></i> Price Trends (দাম কমা-বাড়া)</h3><div id="price-trend-dashboard"></div></div>`; printArea.appendChild(trDiv); trendBox = document.getElementById('price-trend-dashboard'); } } if (trendBox) { let trendHtml = ''; let changedProducts = productsDB.filter(p => p.priceTrend === 'up' || p.priceTrend === 'down'); if (changedProducts.length === 0) { trendBox.innerHTML = '<p style="color:#000; font-weight:bold; text-align:center; padding: 15px 0;">কোনো পরিবর্তন হয়নি।</p>'; } else { changedProducts.forEach(p => { let trendIcon = p.priceTrend === 'up' ? 'Barse' : 'Komse'; let trendColor = p.priceTrend === 'up' ? '#dc2626' : '#059669'; trendHtml += `<div style="display:flex; justify-content:space-between; align-items:center; padding:10px 0; border-bottom:1px solid #cbd5e1;"><div style="font-weight:bold; color:#000; font-size: 15px;">${p.name}</div><div style="color:${trendColor}; font-weight:bold; padding:5px 10px; border: 1px solid ${trendColor}; border-radius:6px; font-size:14px;">${trendIcon} (৳${p.trendDiff.toFixed(2)})</div></div>`; }); trendBox.innerHTML = trendHtml; } } updateAdvChart(); renderHistoricalReport(); }
function updateAdvChart() { let ctx = document.getElementById('advancedAnalyticsChart'); if (!ctx || typeof Chart === 'undefined') return; let salesData = new Array(12).fill(0); let profitData = new Array(12).fill(0); let costData = new Array(12).fill(0); let currentYear = new Date().getFullYear(); salesHistoryDB.forEach(s => { let d = new Date(s.rawDate || s.date); if (d.getFullYear() === currentYear) { salesData[d.getMonth()] += s.total; profitData[d.getMonth()] += (s.profit !== undefined ? s.profit : (s.total * 0.15)); } }); expensesDB.forEach(e => { let d = new Date(e.rawDate || e.date); if (d.getFullYear() === currentYear) { costData[d.getMonth()] += e.amount; } }); if (advAnalyticsChart) { advAnalyticsChart.destroy(); } advAnalyticsChart = new Chart(ctx, { type: 'line', data: { labels: ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'], datasets: [{ label: 'Sales (৳)', data: salesData, borderColor: '#3b82f6', backgroundColor: 'rgba(59, 130, 246, 0.1)', fill: true, tension: 0.3 }, { label: 'Profit (৳)', data: profitData, borderColor: '#10b981', backgroundColor: 'rgba(16, 185, 129, 0.1)', fill: true, tension: 0.3 }, { label: 'Cost (৳)', data: costData, borderColor: '#ef4444', backgroundColor: 'rgba(239, 68, 68, 0.1)', fill: true, tension: 0.3 }] }, options: { responsive: true, maintainAspectRatio: false } }); }

function switchDashboardView(viewMode) { 
    let now = new Date(); let tSell = 0, tProfit = 0, tDueCol = 0, tCost = 0, countBills = 0; let mSell = 0, mProfit = 0, mCost = 0; 
    salesHistoryDB.forEach(sale => { 
        let sd = new Date(sale.rawDate || sale.date); 
        let profitAmt = sale.profit !== undefined ? sale.profit : (sale.total - (sale.total * 0.85)); 
        if (sd.getMonth() === now.getMonth() && sd.getFullYear() === now.getFullYear()) { mSell += sale.total; mProfit += profitAmt; } 
        if (sd.toDateString() === now.toDateString()) { tSell += sale.total; tProfit += profitAmt; countBills++; } 
    }); 
    dueCollectionHistoryDB.forEach(col => { let cd = new Date(col.rawDate || col.date); if (cd.toDateString() === now.toDateString()) { tDueCol += col.amount; } }); 
    expensesDB.forEach(exp => { let ed = exp.rawDate ? new Date(exp.rawDate) : new Date(exp.date); if (ed.getMonth() === now.getMonth() && ed.getFullYear() === now.getFullYear()) { mCost += exp.amount; } if (ed.toDateString() === now.toDateString()) { tCost += exp.amount; } }); 
    let totalMarketDue = customersDB.reduce((sum, cus) => sum + cus.due, 0); let tNetProfit = tProfit - tCost; let mNetProfit = mProfit - mCost; 
    let dtp = document.getElementById('dash-today-profit'); if (dtp) dtp.innerText = `৳ ${tProfit.toFixed(2)}`; 
    let dtnp = document.getElementById('dash-today-net-profit'); if (dtnp) dtnp.innerText = `৳ ${tNetProfit.toFixed(2)}`; 
    let dts = document.getElementById('dash-today-sell'); if (dts) dts.innerText = `৳ ${tSell.toFixed(2)}`; 
    let dtc = document.getElementById('dash-today-cost'); if (dtc) dtc.innerText = `৳ ${tCost.toFixed(2)}`; 
    let dtdc = document.getElementById('dash-today-due-col'); if (dtdc) dtdc.innerText = `৳ ${tDueCol.toFixed(2)}`; 
    let dca = document.getElementById('dash-today-cash'); if (dca) dca.innerText = `৳ ${((tSell + tDueCol) - tCost).toFixed(2)}`; 
    let dtb = document.getElementById('dash-today-bills'); if (dtb) dtb.innerText = `${countBills} টি`; 
    let dms = document.getElementById('dash-month-sell'); if (dms) dms.innerText = `৳ ${mSell.toFixed(2)}`; 
    let dmp = document.getElementById('dash-month-profit'); if (dmp) dmp.innerText = `৳ ${mProfit.toFixed(2)}`; 
    let dmc = document.getElementById('dash-month-cost'); if (dmc) dmc.innerText = `৳ ${mCost.toFixed(2)}`; 
    let dmnp = document.getElementById('dash-month-net-profit'); if (dmnp) dmnp.innerText = `৳ ${mNetProfit.toFixed(2)}`; 
    let dtd = document.getElementById('dash-total-due'); if (dtd) dtd.innerText = `৳ ${totalMarketDue.toFixed(2)}`; 
    
    // Low Stock Alert
    let settingsObj = JSON.parse(localStorage.getItem(`pos_${currentShopID}_settings`) || "{}");
    let lowLimit = parseInt(settingsObj.lowStockLimit) || 5;
    let lowStockItems = productsDB.filter(p => p.stock <= lowLimit);
    let alertDiv = document.getElementById('dashboard-alerts');
    if (alertDiv) {
        if (lowStockItems.length > 0) {
            alertDiv.innerHTML = `<div style="background: #fee2e2; border-left: 4px solid #ef4444; color: #991b1b; padding: 12px 15px; border-radius: 6px; font-weight: bold; display: flex; justify-content: space-between; align-items: center; margin-top: 15px;">
                <span><i class="fa-solid fa-triangle-exclamation"></i> Alert: আপনার ${lowStockItems.length} টি প্রোডাক্টের স্টক শেষ বা শেষের দিকে!</span>
                <button onclick="switchPage('product'); filterLowStock();" style="background: #ef4444; color: #fff; border: none; padding: 5px 10px; border-radius: 4px; cursor: pointer; font-weight: bold;">View Items</button>
            </div>`;
        } else {
            alertDiv.innerHTML = '';
        }
    }
    
    updateChartData(); 
}

function initChart() { const ctx1 = document.getElementById('myChart'); if (!ctx1) return; if (salesChart) { salesChart.destroy(); } let config = { type: 'line', data: { labels: ['6 Days Ago','5 Days Ago','4 Days Ago','3 Days Ago','2 Days Ago','Yesterday','Today'], datasets: [{ label: 'Sales Trend (৳)', data: [0,0,0,0,0,0,0], borderColor: '#3b82f6', backgroundColor: 'rgba(59, 130, 246, 0.2)', borderWidth: 2, fill: true, tension: 0.4 }] }, options: { responsive: true, maintainAspectRatio: false } }; if (typeof Chart !== 'undefined') { salesChart = new Chart(ctx1, config); } }
function updateChartData() { if (!salesChart) return; let dayTotals = [0,0,0,0,0,0,0]; let labels = []; for (let i = 6; i >= 0; i--) { let d = new Date(); d.setDate(d.getDate() - i); labels.push(i === 0 ? 'Today' : i === 1 ? 'Yesterday' : d.toLocaleDateString('en-US', {weekday:'short'})); salesHistoryDB.forEach(s => { let sd = new Date(s.rawDate || s.date); if (sd.toDateString() === d.toDateString()) { dayTotals[6-i] += s.total; } }); } salesChart.data.labels = labels; salesChart.data.datasets[0].data = dayTotals; salesChart.update(); }
function printHTML(htmlContent) { let printFrame = document.getElementById('print-frame'); if (!printFrame) { printFrame = document.createElement('iframe'); printFrame.id = 'print-frame'; printFrame.style.position = 'fixed'; printFrame.style.right = '0'; printFrame.style.bottom = '0'; printFrame.style.width = '0'; printFrame.style.height = '0'; printFrame.style.border = '0'; document.body.appendChild(printFrame); } let doc = printFrame.contentWindow.document; doc.open(); doc.write(`<!DOCTYPE html><html><head><title>SmartPOS Report</title><style>body { font-family: 'Hind Siliguri', sans-serif, Arial; color: #000; padding: 20px; background: white; } table { width: 100%; border-collapse: collapse; margin-top: 15px; font-size: 14px; text-align: left; } th, td { border: 1px solid #000; padding: 8px; color:#000; font-weight:bold; } th { background: #f8fafc; font-weight: bold; -webkit-print-color-adjust: exact; print-color-adjust: exact; } .no-print { display: none !important; } img { max-width: 100%; height: auto; }</style></head><body>${htmlContent}</body></html>`); doc.close(); setTimeout(() => { printFrame.contentWindow.focus(); printFrame.contentWindow.print(); }, 500); }
function printReport(areaId) { const sourceArea = document.getElementById(areaId); if (!sourceArea) return alert("প্রিন্ট এরিয়া পাওয়া যাচ্ছে না!"); let htmlContent = ""; if (sourceArea.tagName.toLowerCase() === 'tbody') { let parentTable = sourceArea.closest('table'); if (parentTable) { let cloneTable = parentTable.cloneNode(true); cloneTable.querySelectorAll('.no-print').forEach(el => el.remove()); htmlContent = cloneTable.outerHTML; } else { htmlContent = `<table>${sourceArea.innerHTML}</table>`; } } else { let tempDiv = document.createElement('div'); tempDiv.innerHTML = sourceArea.outerHTML; let originalCanvases = sourceArea.getElementsByTagName('canvas'); let clonedCanvases = tempDiv.getElementsByTagName('canvas'); for (let i = 0; i < originalCanvases.length; i++) { let img = document.createElement('img'); img.src = originalCanvases[i].toDataURL("image/png"); clonedCanvases[i].parentNode.replaceChild(img, clonedCanvases[i]); } tempDiv.querySelectorAll('.no-print').forEach(el => el.remove()); htmlContent = tempDiv.innerHTML; } let invoiceModal = document.getElementById('invoiceModal'); if (invoiceModal) { invoiceModal.classList.add('hidden'); } printHTML(htmlContent); }
function switchPage(pageId) { document.querySelectorAll('.page-section').forEach(p => { p.classList.add('hidden'); p.classList.remove('active'); }); document.querySelectorAll('.nav-menu li').forEach(li => { li.classList.remove('active'); }); const target = document.getElementById(pageId); if (target) { target.classList.remove('hidden'); target.classList.add('active'); } document.querySelectorAll('.nav-menu li').forEach(li => { if (li.getAttribute('onclick') && li.getAttribute('onclick').includes(`'${pageId}'`)) { li.classList.add('active'); } }); if (pageId === 'dashboard') switchDashboardView('daily'); if (pageId === 'analytics') renderFullAnalytics(); if (pageId === 'due') renderDueTable(); if (pageId === 'profile') loadUserProfileData(); }
function updateTime() { const t = document.getElementById('current-time'); if (t) { t.innerText = new Date().toLocaleString('en-US', { weekday: 'short', year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' }); } }
function checkNetworkStatus() { const badge = document.getElementById('network-badge'); if (!badge) return; if (navigator.onLine) { badge.innerHTML = '<i class="fa-solid fa-cloud-arrow-up"></i> Online Sync'; badge.style.background = '#10b981'; } else { badge.innerHTML = '<i class="fa-solid fa-wifi"></i> Offline Mode'; badge.style.background = '#ef4444'; } }
function loadUserProfileData() { let profileName = document.getElementById('profile-user-name'); if (profileName) profileName.value = currentShopID ? (localStorage.getItem(`pos_${currentShopID}_user_name`) || "") : ""; let profileShop = document.getElementById('profile-shop-name'); if (profileShop) profileShop.value = currentShopID ? (localStorage.getItem(`pos_${currentShopID}_shopname`) || "My Shop") : "My Shop"; let profilePhone = document.getElementById('profile-user-phone'); if (profilePhone) profilePhone.value = currentShopID ? (localStorage.getItem(`pos_${currentShopID}_wanumber`) || "") : ""; let profileEmail = document.getElementById('profile-user-email'); if (profileEmail) profileEmail.value = currentShopID ? (localStorage.getItem(`pos_${currentShopID}_user_email`) || "") : ""; let profileShopId = document.getElementById('profile-display-shopid'); if (profileShopId) profileShopId.innerText = currentShopID || "Not Logged In"; const savedPic = currentShopID ? localStorage.getItem(`pos_${currentShopID}_user_pic`) : null; let displayImg = document.getElementById('display-profile-img'); if (savedPic && savedPic.startsWith('data:image')) { if (displayImg) displayImg.src = savedPic; } else { if (displayImg) displayImg.src = "https://via.placeholder.com/120?text=User"; } }
function downloadJSONBackup() { let backupData = { customers: customersDB, products: productsDB, sales: salesHistoryDB, due_collections: dueCollectionHistoryDB, expenses: expensesDB }; let dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(backupData, null, 2)); let dlAnchorElem = document.createElement('a'); dlAnchorElem.setAttribute("href", dataStr); dlAnchorElem.setAttribute("download", "SmartPOS_Backup_" + new Date().toISOString().split('T')[0] + ".json"); document.body.appendChild(dlAnchorElem); dlAnchorElem.click(); dlAnchorElem.remove(); }
function restoreJSONBackup(event) { let file = event.target.files[0]; if (!file) return; let reader = new FileReader(); reader.onload = function(e) { try { let data = JSON.parse(e.target.result); if (data.customers) customersDB = data.customers; if (data.products) productsDB = data.products; if (data.sales) salesHistoryDB = data.sales; if (data.due_collections) dueCollectionHistoryDB = data.due_collections; if (data.expenses) expensesDB = data.expenses; saveData(); alert("✅ ব্যাকআপ রিস্টোর হয়েছে!"); renderAllTables(); switchDashboardView('daily'); } catch (err) { alert("❌ ভুল ফাইল ফরম্যাট!"); } }; reader.readAsText(file); }
function factoryResetApp() { if (confirm("⚠️ সমস্ত ডাটা মুছে ফেলতে চান?")) { let pass = prompt("লগইন পাসওয়ার্ড বা 'RESET' লিখুন:"); if (pass) { customersDB = []; productsDB = []; salesHistoryDB = []; dueCollectionHistoryDB = []; expensesDB = []; saveDataLocally(currentShopID); if (db && navigator.onLine && !currentShopID.startsWith("TRIAL-")) { db.collection('shops').doc(currentShopID).set({ customers: [], products: [], sales: [], due_collections: [], expenses: [] }, { merge: true }); } alert("✅ সব মুছে ফেলা হয়েছে!"); window.location.reload(); } } }

function openUserSupportModal() { 
    let m = document.getElementById('userSupportModal'); 
    if (m) m.classList.remove('hidden'); 
    
    let contentDiv = m.querySelector('.modal-content > div:nth-child(2)');
    let histDiv = document.getElementById('user-support-history-list');
    if(!histDiv && contentDiv) {
        let h4 = document.createElement('h4');
        h4.style.cssText = "margin-top: 15px; border-bottom: 2px solid #e2e8f0; padding-bottom: 5px; color: #1e293b;";
        h4.innerText = "পূর্বের মেসেজ ও রিপ্লাই";
        contentDiv.appendChild(h4);
        
        histDiv = document.createElement('div');
        histDiv.id = 'user-support-history-list';
        histDiv.style.cssText = "max-height: 200px; overflow-y: auto; font-size: 13px; margin-top: 10px;";
        contentDiv.appendChild(histDiv);
    }
    
    if(histDiv && db && navigator.onLine) {
        histDiv.innerHTML = '<p style="text-align: center; color: #94a3b8;">Loading...</p>';
        db.collection('support_tickets').where('shopID', '==', currentShopID).get().then(snap => {
            histDiv.innerHTML = '';
            if(snap.empty) { histDiv.innerHTML = '<p style="text-align:center; color:#94a3b8;">কোনো মেসেজ নেই।</p>'; return; }
            let tickets = [];
            snap.forEach(doc => tickets.push(doc.data()));
            tickets.sort((a,b) => b.timestamp - a.timestamp);
            tickets.forEach(d => {
                let dateStr = new Date(d.timestamp).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute:'2-digit' });
                let replyHtml = d.adminReply ? `<div style="background: #ecfdf5; padding: 10px; border-radius: 6px; margin-top: 8px; border-left: 4px solid #10b981; color: #065f46;"><b>অ্যাডমিন:</b> ${d.adminReply}</div>` : `<div style="color: #f59e0b; margin-top: 5px; font-size: 12px; font-weight: bold;"><i class="fa-solid fa-clock"></i> Pending...</div>`;
                histDiv.innerHTML += `<div style="background: white; padding: 12px; border-radius: 8px; margin-bottom: 12px; border: 1px solid #cbd5e1;"><div style="font-size: 11px; color: #64748b; margin-bottom: 5px;">${dateStr}</div><b style="color: #3b82f6;"><i class="fa-solid fa-user"></i> আপনি:</b> <span style="color: #1e293b;">${d.message}</span>${replyHtml}</div>`;
            });
        }).catch(e => histDiv.innerHTML = '<p style="color:red;">Loading error.</p>');
    }
}

function printSingleBarcode(name) { let p = productsDB.find(prod => prod.name === name); if (!p) return; let bcode = p.barcode && p.barcode.trim() !== "" ? p.barcode : Math.floor(Math.random() * 89999999 + 10000000).toString(); if (document.getElementById('barcodeModal')) { document.getElementById('barcodeModal').classList.remove('hidden'); } if (document.getElementById('barcode-shop-name')) document.getElementById('barcode-shop-name').innerText = shopName; if (document.getElementById('barcode-prod-name')) document.getElementById('barcode-prod-name').innerText = p.name; if (document.getElementById('barcode-price')) document.getElementById('barcode-price').innerText = `৳ ${p.sell}`; try { JsBarcode("#barcode-svg", bcode, { format: "CODE128", lineColor: "#000", width: 2, height: 40, displayValue: true, fontSize: 14, margin: 0 }); } catch(e) { console.log(e); } }
function printBarcodeStickers() { let qtyInput = document.getElementById('barcode-qty'); let qty = parseInt(qtyInput ? qtyInput.value : 1) || 1; let stickerHTML = document.getElementById('barcode-print-area').innerHTML; let fullPageHtml = `<div style="display:flex; flex-wrap:wrap; gap:10px; justify-content:center;">`; for (let i = 0; i < qty; i++) { fullPageHtml += `<div style="border:1px solid #ccc; padding:10px; border-radius:5px; margin-bottom:10px;">${stickerHTML}</div>`; } fullPageHtml += `</div>`; printHTML(fullPageHtml); }
function switchAdminTab(event, tabId) { document.querySelectorAll('.admin-tab-content').forEach(content => { content.style.display = 'none'; }); document.querySelectorAll('.admin-tab-btn').forEach(btn => { btn.classList.remove('active'); btn.style.background = 'transparent'; btn.style.color = '#38bdf8'; }); document.getElementById(tabId).style.display = 'block'; event.currentTarget.classList.add('active'); event.currentTarget.style.background = '#38bdf8'; event.currentTarget.style.color = '#0f172a'; }
document.addEventListener('keydown', function(event) { if (event.ctrlKey && event.shiftKey && event.key === 'A') { let modal = document.getElementById('adminLicenseModal'); if (modal) modal.classList.remove('hidden'); } });

function renderCart() { const body = document.getElementById('cart-items'); if (!body) return; body.innerHTML = ''; let subtotal = 0; if (cartItems.length === 0) { body.innerHTML = `<tr><td colspan="5" style="text-align:center; color:#000; font-weight:bold; padding:20px;">কোনো প্রোডাক্ট যোগ করা হয়নি</td></tr>`; } else { cartItems.forEach((item, i) => { let total = item.qty * item.price; subtotal += total; body.innerHTML += `<tr style="border-bottom:1px solid #cbd5e1;"><td style="font-weight:bold; color:#000000; font-size:14px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; max-width:130px;" title="${item.name}">${item.name}</td><td><input type="number" step="any" value="${item.qty}" style="width:70px; height: 38px; font-size: 15px; text-align:center; padding:6px; margin:0; font-weight:bold; border:2px solid #000; border-radius:6px; background: #fff; color: #000;" onchange="updateQty(${i}, this.value)"></td><td><input type="number" step="any" value="${item.price}" style="width:75px; height: 38px; padding:6px; margin:0; border:2px solid #000; border-radius:6px; color:#000; font-weight:bold;" onchange="updateCartPrice(${i}, this.value)"></td><td><input type="number" step="any" value="${total.toFixed(2)}" style="width:85px; height: 38px; font-size: 15px; padding:6px; margin:0; border:2px solid #10b981; border-radius:6px; color:#10b981; font-weight:bold; background: #ecfdf5;" onchange="updateCartTotalDirectly(${i}, this.value)" title="মোট টাকা এখানে বসালে পরিমাণ অটো সেট হবে"></td><td><button class="btn btn-danger btn-small" onclick="removeFromCart(${i})">X</button></td></tr>`; }); } cartTotal = subtotal; calculateCartTotal(); }
function updateCartTotalDirectly(i, val) { let newTotal = parseFloat(val); if (newTotal < 0 || isNaN(newTotal)) { newTotal = 0; } let currentPrice = cartItems[i].price; if (currentPrice > 0) { cartItems[i].qty = parseFloat((newTotal / currentPrice).toFixed(3)); } else { cartItems[i].price = newTotal; cartItems[i].qty = 1; } renderCart(); }

function resetBillingPage() { renderAllTables(); populateDropdowns(); renderSalesHistory(); cartItems = []; renderCart(); walkIn(); let discInput = document.getElementById('bill-discount'); if (discInput) discInput.value = ''; }

function finalizeUIRender() {
    applyShopBranding(); applyGlobalBranding(); renderAllTables(); populateDropdowns(); renderSalesHistory(); updateCostUI(); initChart(); switchDashboardView('daily'); 
    if (!document.querySelector('.page-section.active')) switchPage('dashboard'); 
    if (document.getElementById('profile') && document.getElementById('profile').classList.contains('active')) loadUserProfileData(); 
    let dashHeader = document.querySelector('#dashboard .header-bar'); if (dashHeader) { dashHeader.classList.add('no-print'); if (!document.getElementById('btn-print-dash')) { dashHeader.insertAdjacentHTML('afterbegin', `<button id="btn-print-dash" class="btn btn-success" style="box-shadow: 0 2px 5px rgba(16, 185, 129, 0.4);" onclick="printReport('dashboard')"><i class="fa-solid fa-print"></i> Print</button>`); } }
}
