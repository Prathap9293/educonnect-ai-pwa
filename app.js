const tutorData = [
  {id:"t1",name:"Dr. Ananya Sharma",subject:"Engineering Mathematics",qualification:"Ph.D. Mathematics",experience:"8 years experience",price:600,rating:"4.9",initials:"AS"},
  {id:"t2",name:"Prof. Rahul Verma",subject:"Computer Science",qualification:"M.Tech Computer Science",experience:"6 years experience",price:500,rating:"4.8",initials:"RV"},
  {id:"t3",name:"Dr. Priya Nair",subject:"Physics",qualification:"Ph.D. Physics",experience:"9 years experience",price:550,rating:"4.9",initials:"PN"},
  {id:"t4",name:"Prof. Arjun Mehta",subject:"Data Structures",qualification:"M.Tech Software Engineering",experience:"7 years experience",price:450,rating:"4.7",initials:"AM"}
];

const $ = (selector) => document.querySelector(selector);
const safeRead = (key, fallback) => {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; }
  catch { return fallback; }
};
let bookings = safeRead("educonnect_bookings", []);
let activeSubject = "All";
let currentTutor = null;
let toastTimer;

function showToast(message) {
  const toast = $("#toast");
  toast.textContent = message;
  toast.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("show"), 2600);
}

function renderTutors() {
  const query = $("#searchInput").value.trim().toLowerCase();
  const filtered = tutorData.filter(t => {
    const matchesQuery = `${t.name} ${t.subject} ${t.qualification}`.toLowerCase().includes(query);
    const matchesSubject = activeSubject === "All" || t.subject === activeSubject;
    return matchesQuery && matchesSubject;
  });
  $("#resultCount").textContent = `${filtered.length} tutor${filtered.length === 1 ? "" : "s"}`;
  $("#noResults").hidden = filtered.length > 0;
  $("#tutorGrid").innerHTML = filtered.map(t => `
    <article class="tutor-card">
      <div class="tutor-top">
        <div class="avatar">${t.initials}</div>
        <div><div class="tutor-name">${escapeHtml(t.name)}</div><div class="tutor-qual">${escapeHtml(t.qualification)}</div></div>
        <span class="rating">★ ${t.rating}</span>
      </div>
      <div class="subject">${escapeHtml(t.subject)}</div>
      <div class="experience">${escapeHtml(t.experience)}</div>
      <div class="tutor-bottom">
        <div class="price">₹${t.price}<small> / class</small></div>
        <button class="primary-btn book-btn" data-id="${t.id}">Book class →</button>
      </div>
    </article>`).join("");
  document.querySelectorAll(".book-btn").forEach(btn => btn.addEventListener("click", () => openBooking(btn.dataset.id)));
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, char => ({
    "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"
  }[char]));
}

function openBooking(id) {
  currentTutor = tutorData.find(t => t.id === id);
  if (!currentTutor) return;
  $("#dialogTutorName").textContent = currentTutor.name;
  $("#dialogSubject").textContent = currentTutor.subject;
  $("#dialogPrice").textContent = `₹${currentTutor.price}`;
  $("#selectedTutorId").value = currentTutor.id;
  const date = new Date();
  date.setDate(date.getDate() + 1);
  $("#classDate").min = new Date().toISOString().slice(0,10);
  $("#classDate").value = date.toISOString().slice(0,10);
  $("#bookingDialog").showModal();
}

function renderBookings() {
  $("#bookingCount").textContent = bookings.length;
  const list = $("#bookingList");
  if (!bookings.length) {
    list.innerHTML = `<div class="empty-state">You have no bookings yet.<br><br>Explore teachers and book your first class.</div>`;
    return;
  }
  list.innerHTML = bookings.map(b => `
    <div class="booking-row">
      <div class="avatar">${escapeHtml(b.initials)}</div>
      <div class="booking-info"><strong>${escapeHtml(b.subject)}</strong><p>${escapeHtml(b.name)} · ${escapeHtml(b.date)} · ${escapeHtml(b.time)}</p><b>₹${Number(b.price).toLocaleString("en-IN")}</b></div>
      <span class="status">Demo request</span>
    </div>`).join("") + `<p class="fine-print">These bookings are saved only in this browser on this device. No teacher has been notified and no payment has been taken.</p>`;
}

function navigate(page) {
  const pages = {explore:"#exploreSection",bookings:"#bookingsSection",ai:"#aiSection",profile:"#profileSection"};
  Object.entries(pages).forEach(([key, selector]) => {
    $(selector).hidden = key !== page;
  });
  document.querySelectorAll(".nav-item").forEach(item => item.classList.toggle("active", item.dataset.page === page));
  window.scrollTo({top:0,behavior:"smooth"});
  if (page === "bookings") renderBookings();
}

$("#searchInput").addEventListener("input", renderTutors);
$("#subjectChips").addEventListener("click", event => {
  const chip = event.target.closest("[data-subject]");
  if (!chip) return;
  activeSubject = chip.dataset.subject;
  document.querySelectorAll(".chip").forEach(item => item.classList.toggle("active", item === chip));
  renderTutors();
});
document.querySelectorAll(".nav-item").forEach(item => item.addEventListener("click", () => navigate(item.dataset.page)));

$("#bookingForm").addEventListener("submit", event => {
  if (event.submitter?.value === "cancel") return;
  event.preventDefault();
  if (!currentTutor || !$("#classDate").value || !$("#classTime").value) return;
  const booking = {
    id: crypto.randomUUID ? crypto.randomUUID() : String(Date.now()),
    tutorId: currentTutor.id,
    name: currentTutor.name,
    subject: currentTutor.subject,
    initials: currentTutor.initials,
    price: currentTutor.price,
    date: $("#classDate").value,
    time: $("#classTime").value,
    createdAt: new Date().toISOString()
  };
  bookings.unshift(booking);
  localStorage.setItem("educonnect_bookings", JSON.stringify(bookings));
  $("#bookingDialog").close();
  renderBookings();
  navigate("bookings");
  showToast("Demo booking saved on this device.");
});

$("#askAiBtn").addEventListener("click", () => {
  const question = $("#aiQuestion").value.trim();
  if (!question) { showToast("Please enter a study question first."); return; }
  $("#aiAnswer").hidden = false;
  $("#aiAnswer").textContent = "Thanks for your question. The AI study assistant is part of the planned backend integration and is not connected in this preview. Your question has not been sent to an AI service.";
});

document.querySelectorAll('input[name="plan"]').forEach(input => {
  input.addEventListener("change", () => showToast(`${input.value} selected for preview. No payment or subscription created.`));
});

let deferredInstallPrompt = null;
window.addEventListener("beforeinstallprompt", event => {
  event.preventDefault();
  deferredInstallPrompt = event;
  $("#installBtn").hidden = false;
});
$("#installBtn").addEventListener("click", async () => {
  if (!deferredInstallPrompt) {
    showToast("Use your browser menu and choose Add to Home screen.");
    return;
  }
  deferredInstallPrompt.prompt();
  await deferredInstallPrompt.userChoice;
  deferredInstallPrompt = null;
  $("#installBtn").hidden = true;
});

renderTutors();
renderBookings();

// Supabase email authentication (student/teacher self-registration).
let authMode = 'signin';
let supabaseClient = null;
try {
  if (window.supabase?.createClient && window.EDUCONNECT_SUPABASE_URL && window.EDUCONNECT_SUPABASE_PUBLISHABLE_KEY) {
    supabaseClient = window.supabase.createClient(
      window.EDUCONNECT_SUPABASE_URL,
      window.EDUCONNECT_SUPABASE_PUBLISHABLE_KEY
    );
  }
} catch (error) {
  console.error('Supabase initialization failed:', error);
}

const authDialog = document.querySelector('#authDialog');
const authForm = document.querySelector('#authForm');
const authMessage = document.querySelector('#authMessage');
const authModeBtn = document.querySelector('#authModeBtn');
const authSubmitBtn = document.querySelector('#authSubmitBtn');

function setAuthMode(mode) {
  authMode = mode;
  const signup = mode === 'signup';
  $('#authTitle').textContent = signup ? 'Create account' : 'Sign in';
  $('#authNameWrap').hidden = !signup;
  $('#authRoleWrap').hidden = !signup;
  $('#authName').required = signup;
  $('#authPassword').autocomplete = signup ? 'new-password' : 'current-password';
  authSubmitBtn.textContent = signup ? 'Create account' : 'Sign in';
  authModeBtn.textContent = signup ? 'Already have an account? Sign in' : 'Create a new account';
  authMessage.textContent = signup
    ? 'Choose Student or Teacher. Teacher accounts are not automatically verified.'
    : 'If email confirmation is enabled, verify your email before signing in.';
}

function openAuth() {
  if (!supabaseClient) {
    showToast('Authentication configuration could not load. Check your internet connection.');
    return;
  }
  setAuthMode('signin');
  authDialog.showModal();
}

function renderSignedInUser(user, profile) {
  if (!user) {
    $('#profileName').textContent = 'Guest account';
    $('#profileEmail').textContent = 'Sign in to manage your profile';
    $('#profileRole').textContent = '';
    if ($('#teacherPanel')) $('#teacherPanel').hidden = true;
    $('#profileAvatar').textContent = 'G';
    $('#authOpenBtn').textContent = 'Sign in';
    $('#signOutBtn').hidden = true;
    return;
  }
  const name = profile?.full_name || user.user_metadata?.full_name || 'AcharyaVana AI user';
  $('#profileName').textContent = name;
  $('#profileEmail').textContent = user.email || '';
  $('#profileRole').textContent = profile?.role ? `Account type: ${profile.role}` : 'Profile is being prepared';
  $('#profileAvatar').textContent = name.trim().charAt(0).toUpperCase();
  $('#authOpenBtn').textContent = 'Account';
  $('#signOutBtn').hidden = false;
}

async function refreshAuthState() {
  if (!supabaseClient) return;
  const { data: { user }, error } = await supabaseClient.auth.getUser();
  if (error || !user) {
    renderSignedInUser(null, null);
    return;
  }
  const { data: profile, error: profileError } = await supabaseClient
    .from('profiles').select('full_name, role').eq('id', user.id).maybeSingle();
  if (profileError) console.warn('Profile lookup:', profileError.message);
  renderSignedInUser(user, profile);
  await loadTeacherProfile(user, profile);
}


async function loadTeacherProfile(user, profile) {
  const panel = $('#teacherPanel');
  if (!panel) return;
  const isTeacher = profile?.role === 'teacher';
  panel.hidden = !isTeacher;
  if (!isTeacher || !supabaseClient) return;
  const { data, error } = await supabaseClient
    .from('teacher_profiles')
    .select('headline, qualifications, subjects, experience_years, hourly_rate_paise, verified, bio')
    .eq('user_id', user.id)
    .maybeSingle();
  if (error) {
    $('#teacherProfileMessage').textContent = 'Teacher profile setup needs the database access update. Please contact the project administrator.';
    console.warn('Teacher profile lookup:', error.message);
    return;
  }
  if (!data) {
    $('#teacherApprovalStatus').textContent = 'Not submitted';
    return;
  }
  $('#teacherHeadline').value = data.headline || '';
  $('#teacherSubjects').value = Array.isArray(data.subjects) ? data.subjects.join(', ') : '';
  $('#teacherQualifications').value = data.qualifications || '';
  $('#teacherExperience').value = data.experience_years ?? 0;
  $('#teacherRate').value = Math.round((data.hourly_rate_paise || 0) / 100);
  $('#teacherBio').value = data.bio || '';
  $('#teacherApprovalStatus').textContent = data.verified ? 'Approved' : 'Pending review';
  $('#teacherApprovalStatus').classList.toggle('approved', !!data.verified);
  $('#saveTeacherProfile').disabled = !!data.verified;
  if (data.verified) {
    $('#teacherProfileMessage').textContent = 'Your profile has been approved. Contact support if you need to change it.';
  }
}

$('#teacherProfileForm')?.addEventListener('submit', async event => {
  event.preventDefault();
  const { data: { user } } = await supabaseClient.auth.getUser();
  if (!user) { $('#teacherProfileMessage').textContent = 'Please sign in again.'; return; }
  const subjects = $('#teacherSubjects').value.split(',').map(s => s.trim()).filter(Boolean).slice(0, 20);
  if (!subjects.length) { $('#teacherProfileMessage').textContent = 'Enter at least one subject.'; return; }
  const rateRupees = Number($('#teacherRate').value);
  const experience = Number($('#teacherExperience').value);
  if (!Number.isInteger(rateRupees) || rateRupees < 0 || rateRupees > 100000 ||
      !Number.isInteger(experience) || experience < 0 || experience > 60) {
    $('#teacherProfileMessage').textContent = 'Check the experience and hourly rate values.';
    return;
  }
  const payload = {
    user_id: user.id,
    headline: $('#teacherHeadline').value.trim(),
    subjects,
    qualifications: $('#teacherQualifications').value.trim(),
    experience_years: experience,
    hourly_rate_paise: rateRupees * 100,
    bio: $('#teacherBio').value.trim(),
    verified: false
  };
  if (!payload.headline || !payload.qualifications) {
    $('#teacherProfileMessage').textContent = 'Complete the headline and qualifications fields.';
    return;
  }
  $('#saveTeacherProfile').disabled = true;
  $('#teacherProfileMessage').textContent = 'Saving…';
  try {
    const { data: existing, error: readError } = await supabaseClient
      .from('teacher_profiles').select('user_id, verified').eq('user_id', user.id).maybeSingle();
    if (readError) throw readError;
    if (existing?.verified) throw new Error('This profile is already approved and cannot be edited here.');
    const result = existing
      ? await supabaseClient.from('teacher_profiles').update(payload).eq('user_id', user.id)
      : await supabaseClient.from('teacher_profiles').insert(payload);
    if (result.error) throw result.error;
    $('#teacherApprovalStatus').textContent = 'Pending review';
    $('#teacherApprovalStatus').classList.remove('approved');
    $('#teacherProfileMessage').textContent = 'Profile saved. It is awaiting administrator review and is not yet bookable.';
    showToast('Teacher profile submitted for review.');
  } catch (error) {
    $('#teacherProfileMessage').textContent = error.message || 'Could not save the teacher profile.';
    $('#saveTeacherProfile').disabled = false;
  }
});

$('#authOpenBtn').addEventListener('click', async () => {
  if (!supabaseClient) return openAuth();
  const { data: { user } } = await supabaseClient.auth.getUser();
  if (user) navigate('profile'); else openAuth();
});
$('#authCloseBtn').addEventListener('click', () => authDialog.close());
authModeBtn.addEventListener('click', () => setAuthMode(authMode === 'signin' ? 'signup' : 'signin'));

$('#authResetBtn')?.addEventListener('click', async () => {
  if (!supabaseClient) return;
  const email = $('#authEmail').value.trim();
  if (!email) {
    authMessage.textContent = 'Enter your email address first, then choose Forgot password.';
    $('#authEmail').focus();
    return;
  }
  const resetBtn = $('#authResetBtn');
  resetBtn.disabled = true;
  authMessage.textContent = 'Sending a secure password-reset link…';
  try {
    const { error } = await supabaseClient.auth.resetPasswordForEmail(email, {
      redirectTo: window.location.origin
    });
    if (error) throw error;
    authMessage.textContent = 'If an account exists for this email, a password-reset link has been sent. Check your inbox and spam folder.';
  } catch (error) {
    authMessage.textContent = error.message || 'Could not send the reset email. Please try again.';
  } finally {
    resetBtn.disabled = false;
  }
});

authForm.addEventListener('submit', async event => {
  event.preventDefault();
  if (!supabaseClient) {
    authMessage.textContent = 'Supabase did not initialize. Check config.js and internet access.';
    return;
  }
  authSubmitBtn.disabled = true;
  authMessage.textContent = 'Please wait…';
  const email = $('#authEmail').value.trim();
  const password = $('#authPassword').value;
  try {
    if (authMode === 'signup') {
      const fullName = $('#authName').value.trim();
      const role = $('#authRole').value === 'Teacher' ? 'Teacher' : 'Student';
      const { data, error } = await supabaseClient.auth.signUp({
        email,
        password,
        options: {
          data: { full_name: fullName, role },
          emailRedirectTo: window.location.origin
        }
      });
      if (error) throw error;
      if (data.session) {
        authMessage.textContent = 'Account created. Your profile is being loaded.';
        await refreshAuthState();
        authDialog.close();
        showToast('Your AcharyaVana AI account is ready.');
      } else {
        authMessage.textContent = 'Registration received. Check your email for the confirmation link, then sign in.';
      }
    } else {
      const { error } = await supabaseClient.auth.signInWithPassword({ email, password });
      if (error) throw error;
      await refreshAuthState();
      authDialog.close();
      showToast('Signed in successfully.');
    }
  } catch (error) {
    authMessage.textContent = error.message || 'Something went wrong. Please try again.';
  } finally {
    authSubmitBtn.disabled = false;
  }
});

$('#signOutBtn').addEventListener('click', async () => {
  if (!supabaseClient) return;
  const { error } = await supabaseClient.auth.signOut();
  if (error) { showToast(error.message); return; }
  renderSignedInUser(null, null);
  showToast('You have signed out.');
});

if (supabaseClient) {
  supabaseClient.auth.onAuthStateChange((event, _session) => {
    // Defer profile lookup to avoid doing additional Supabase work inside the auth callback.
    if (event === 'PASSWORD_RECOVERY') {
      setTimeout(async () => {
        const nextPassword = window.prompt('Enter a new password (at least 8 characters):');
        if (nextPassword === null) {
          showToast('Password update cancelled. Request another reset link when ready.');
          return;
        }
        if (nextPassword.length < 8) {
          showToast('Use at least 8 characters. Request another reset link to try again.');
          return;
        }
        const { error } = await supabaseClient.auth.updateUser({ password: nextPassword });
        if (error) showToast(error.message || 'Password could not be updated.');
        else showToast('Password updated. You can now sign in.');
      }, 0);
      return;
    }
    setTimeout(() => refreshAuthState(), 0);
  });
  refreshAuthState();
}
