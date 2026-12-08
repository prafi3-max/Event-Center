// ==========================================
// EVENTCENTER AUTHENTICATION
// ==========================================

let pendingSignupEmail = "";

function setSectionActive(sectionId, active) {
    const el = document.getElementById(sectionId);
    if (el) {
        el.classList.toggle("active", active);
    }
}

function showLogin() {
    setSectionActive("loginSection", true);
    setSectionActive("signupSection", false);
    setSectionActive("otpSection", false);
}

function showSignup() {
    setSectionActive("loginSection", false);
    setSectionActive("signupSection", true);
    setSectionActive("otpSection", false);
}

function showOTP() {
    setSectionActive("loginSection", false);
    setSectionActive("signupSection", false);
    setSectionActive("otpSection", true);
}

// ==========================================
// LOGIN
// ==========================================

const loginForm = document.getElementById("loginForm");

if (loginForm) {
    loginForm.addEventListener("submit", async function (event) {
        event.preventDefault();

        const email = document.getElementById("loginEmail").value.trim();
        const password = document.getElementById("loginPassword").value;
        const message = document.getElementById("loginMessage");

        if (!supabaseClient) {
            message.style.color = "#dc2626";
            message.textContent = "Authentication service failed to load.";
            return;
        }

        message.style.color = "#7c3aed";
        message.textContent = "Logging in... ⏳";

        try {
            const { data, error } = await supabaseClient.auth.signInWithPassword({
                email: email,
                password: password
            });

            if (error) {
                message.style.color = "#dc2626";
                message.textContent = error.message;
                return;
            }

            message.style.color = "#15803d";
            message.textContent = "Login successful! 🎉";

            setTimeout(function () {
                if (data.user && data.user.id === "8d4dc524-6353-40b9-bdb3-924e88a8e715") {
                    window.location.href = getAppUrl("pages/dashboard/admin-dashboard.html");
                } else {
                    window.location.href = getAppUrl("pages/dashboard/dashboard.html");
                }
            }, 800);
        } catch (err) {
            console.error("LOGIN ERROR:", err);
            message.style.color = "#dc2626";
            message.textContent = "Unable to reach authentication server. Please check your connection or Supabase config.";
        }
    });
}

// ==========================================
// SIGNUP (SUPPORTS BOTH auth.html AND signup.html)
// ==========================================

async function handleSignup(event) {
    event.preventDefault();

    const message = document.getElementById("signupMessage");
    const nameInput = document.getElementById("signupName") || document.getElementById("name");
    const emailInput = document.getElementById("signupContact") || document.getElementById("email");
    const passwordInput = document.getElementById("signupPassword") || document.getElementById("password");
    const confirmInput = document.getElementById("signupConfirmPassword");

    const signupName = nameInput ? nameInput.value.trim() : "";
    const signupEmail = emailInput ? emailInput.value.trim() : "";
    const signupPassword = passwordInput ? passwordInput.value : "";
    const confirmPassword = confirmInput ? confirmInput.value : signupPassword;

    if (!signupName) {
        message.style.color = "#dc2626";
        message.textContent = "Please enter your full name.";
        return;
    }

    if (!signupEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(signupEmail)) {
        message.style.color = "#dc2626";
        message.textContent = "Please enter a valid email.";
        return;
    }

    if (signupPassword.length < 6) {
        message.style.color = "#dc2626";
        message.textContent = "Password must be at least 6 characters.";
        return;
    }

    if (confirmInput && signupPassword !== confirmPassword) {
        message.style.color = "#dc2626";
        message.textContent = "Passwords do not match.";
        return;
    }

    if (!supabaseClient) {
        message.style.color = "#dc2626";
        message.textContent = "Authentication service failed to load.";
        return;
    }

    message.style.color = "#7c3aed";
    message.textContent = "Creating your account... ⏳";

    try {
        const { error } = await supabaseClient.auth.signUp({
            email: signupEmail,
            password: signupPassword,
            options: {
                data: {
                    full_name: signupName
                },
                emailRedirectTo: getAppUrl("pages/auth/auth.html")
            }
        });

        if (error) {
            console.error("SIGNUP ERROR:", error);
            message.style.color = "#dc2626";
            message.textContent = error.message;
            return;
        }

        pendingSignupEmail = signupEmail;
        message.style.color = "#15803d";
        message.textContent =
            "Account created! 📩 Please check your email and click the confirmation link (or enter the OTP if sent).";

        const form = document.getElementById("signupForm");
        if (form) {
            form.reset();
        }
    } catch (err) {
        console.error("SIGNUP ERROR:", err);
        message.style.color = "#dc2626";
        message.textContent = "Unable to reach authentication server. Please check your connection or Supabase config.";
    }
}

const signupForm = document.getElementById("signupForm");
if (signupForm) {
    signupForm.addEventListener("submit", handleSignup);
}

// ==========================================
// OTP VERIFICATION & RESEND
// ==========================================

async function verifySignupOTP() {
    const otpInput = document.getElementById("otpCode");
    const otpMessage = document.getElementById("otpMessage");
    const token = otpInput ? otpInput.value.trim() : "";

    if (!pendingSignupEmail) {
        otpMessage.style.color = "#dc2626";
        otpMessage.textContent = "Please sign up first so we know which email to verify.";
        return;
    }

    if (!token || token.length < 6) {
        otpMessage.style.color = "#dc2626";
        otpMessage.textContent = "Please enter the 6-digit OTP sent to your email.";
        return;
    }

    otpMessage.style.color = "#7c3aed";
    otpMessage.textContent = "Verifying OTP... ⏳";

    try {
        const { error } = await supabaseClient.auth.verifyOtp({
            email: pendingSignupEmail,
            token: token,
            type: "signup"
        });

        if (error) {
            otpMessage.style.color = "#dc2626";
            otpMessage.textContent = error.message;
            return;
        }

        otpMessage.style.color = "#15803d";
        otpMessage.textContent = "Email verified! 🎉 Redirecting to dashboard...";

        setTimeout(function () {
            window.location.href = getAppUrl("pages/dashboard/dashboard.html");
        }, 800);
    } catch (err) {
        console.error("OTP VERIFY ERROR:", err);
        otpMessage.style.color = "#dc2626";
        otpMessage.textContent = "Unable to reach authentication server. Please check your connection or Supabase config.";
    }
}

async function resendSignupOTP() {
    const otpMessage = document.getElementById("otpMessage");

    if (!pendingSignupEmail) {
        otpMessage.style.color = "#dc2626";
        otpMessage.textContent = "Please sign up first to resend verification.";
        return;
    }

    otpMessage.style.color = "#7c3aed";
    otpMessage.textContent = "Resending verification email... ⏳";

    try {
        const { error } = await supabaseClient.auth.resend({
            type: "signup",
            email: pendingSignupEmail,
            options: {
                emailRedirectTo: getAppUrl("pages/auth/auth.html")
            }
        });

        if (error) {
            otpMessage.style.color = "#dc2626";
            otpMessage.textContent = error.message;
            return;
        }

        otpMessage.style.color = "#15803d";
        otpMessage.textContent = "Verification email resent! 📩";
    } catch (err) {
        console.error("OTP RESEND ERROR:", err);
        otpMessage.style.color = "#dc2626";
        otpMessage.textContent = "Unable to reach authentication server. Please check your connection or Supabase config.";
    }
}

// ==========================================
// LOGOUT
// ==========================================

async function logout() {
    if (supabaseClient) {
        const { error } = await supabaseClient.auth.signOut();
        if (error) {
            alert(error.message);
            return;
        }
    }

    window.location.href = getAppUrl("pages/auth/auth.html");
}
