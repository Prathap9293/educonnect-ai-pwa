let tutorData = [];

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

async function renderTutors() {
  const query = $("#searchInput").value.trim().toLowerCase();
  const grid = $("#tutorGrid");
  if (!supabaseClient) {
    grid.innerHTML = '<div class="empty-state">Teacher listings will appear when the platform connection is available.</div>';
    $("#resultCount").textContent = "0 teachers";
    $("#noResults").hidden = true;
    return;
  }
  grid.innerHTML = '<div class="empty-state">Loading approved teachers…</div>';
  const { data: teachers, error } = await supabaseClient.from("teacher_profiles")
    .select("user_id, headline, qualifications, subjects, experience_years, hourly_rate_paise, verified, bio")
    .eq("verified", true).order("hourly_rate_paise", { ascending: true });
  if (error) {
    console.warn("Teacher discovery:", error.message);
    grid.innerHTML = '<div class="empty-state">Teacher listings could not be loaded. Please try again.</div>';
    $("#resultCount").textContent = "Unavailable";
    return;
  }
  const ids = (teachers || []).map(t => t.user_id);
  const { data: profiles, error: profileError } = ids.length
    ? await supabaseClient.from("profiles").select("id, full_name").in("id", ids)
    : { data: [], error: null };
  if (profileError) console.warn("Teacher names:", profileError.message);
  const names = new Map((profiles || []).map(p => [p.id, p.full_name]));
  tutorData = (teachers || []).map(t => {
    const name = names.get(t.user_id) || "Verified teacher";
    return { id:t.user_id, name, subject:Array.isArray(t.subjects)?t.subjects.join(", "):"",
      qualification:t.qualifications||"Qualifications shared on profile",
      experience:(Number(t.experience_years)||0)+" years experience",
      price:Math.round((Number(t.hourly_rate_paise)||0)/100), rating:"",
      initials:name.split(/\s+/).map(v=>v[0]).join("").slice(0,2).toUpperCase(),
      headline:t.headline||"", bio:t.bio||"" };
  });
  const filtered = tutorData.filter(t =>
    (`${t.name} ${t.subject} ${t.qualification} ${t.headline}`).toLowerCase().includes(query) &&
    (activeSubject === "All" || t.subject.toLowerCase().includes(activeSubject.toLowerCase())));
  $("#resultCount").textContent = `${filtered.length} teacher${filtered.length===1?"":"s"}`;
  $("#noResults").hidden = filtered.length > 0;
  grid.innerHTML = filtered.map(t => `
    <article class="tutor-card"><div class="tutor-top"><div class="avatar">${escapeHtml(t.initials)}</div>
    <div><div class="tutor-name">${escapeHtml(t.name)}</div><div class="tutor-qual">${escapeHtml(t.qualification)}</div></div>
    <span class="rating">✓ Verified</span></div><div class="subject">${escapeHtml(t.headline||t.subject)}</div>
    <div class="experience">${escapeHtml(t.subject)} · ${escapeHtml(t.experience)}</div>
    <div class="tutor-bottom"><div class="price">₹${t.price.toLocaleString("en-IN")}<small> / hour</small></div>
    <button class="primary-btn book-btn" data-id="${t.id}">View availability →</button></div></article>`).join("");
  grid.querySelectorAll(".book-btn").forEach(btn=>btn.addEventListener("click",()=>openBooking(btn.dataset.id)));
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, char => ({
    "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"
  }[char]));
}

let availableSlots = [];
async function openBooking(id) {
  currentTutor = tutorData.find(t => t.id === id);
  if (!currentTutor) return;
  const { data: { user } } = await supabaseClient.auth.getUser();
  if (!user) { showToast("Sign in as a student to book a class."); openAuth(); return; }
  const { data: profile } = await supabaseClient.from("profiles").select("role").eq("id", user.id).maybeSingle();
  if (profile?.role !== "student") { showToast("Only student accounts can book classes."); return; }
  $("#dialogTutorName").textContent = currentTutor.name;
  $("#dialogSubject").textContent = currentTutor.subject;
  $("#dialogPrice").textContent = `₹${currentTutor.price.toLocaleString("en-IN")} / hour`;
  $("#selectedTutorId").value = currentTutor.id;
  $("#classDate").min = new Date().toISOString().slice(0,10);
  $("#classDate").value = "";
  $("#classTime").innerHTML = '<option value="">Choose a date first</option>';
  $("#confirmBooking").disabled = true;
  $("#bookingDialog").showModal();
}
async function loadAvailableSlots() {
  const date = $("#classDate").value, select = $("#classTime");
  availableSlots = [];
  select.innerHTML = '<option value="">Loading…</option>';
  $("#confirmBooking").disabled = true;
  if (!date || !currentTutor) return;
  const from = new Date(date + "T00:00:00").toISOString();
  const to = new Date(date + "T23:59:59").toISOString();
  const { data, error } = await supabaseClient.from("teacher_availability")
    .select("id, starts_at, ends_at").eq("teacher_id", currentTutor.id)
    .eq("is_booked", false).gte("starts_at", from).lte("starts_at", to)
    .gt("ends_at", new Date().toISOString()).order("starts_at");
  if (error) { select.innerHTML = '<option value="">Availability unavailable</option>'; showToast("Could not load availability."); return; }
  availableSlots = data || [];
  select.innerHTML = availableSlots.length
    ? '<option value="">Select an available slot</option>' + availableSlots.map(v => `<option value="${v.id}">${new Date(v.starts_at).toLocaleTimeString([], {hour:"2-digit",minute:"2-digit"})} – ${new Date(v.ends_at).toLocaleTimeString([], {hour:"2-digit",minute:"2-digit"})}</option>`).join("")
    : '<option value="">No available slots on this date</option>';
}
$("#classDate").addEventListener("change", loadAvailableSlots);
$("#classTime").addEventListener("change", () => { $("#confirmBooking").disabled = !availableSlots.some(v => v.id === $("#classTime").value); });

async function renderBookings() {
  const list = $("#bookingList");
  const { data: { user } } = await supabaseClient.auth.getUser();
  if (!user) { $("#bookingCount").textContent="0"; list.innerHTML='<div class="empty-state">Sign in to view your bookings.</div>'; return; }
  const { data, error } = await supabaseClient.from("bookings")
    .select("id, teacher_id, subject, starts_at, duration_minutes, amount_paise, status")
    .eq("student_id", user.id).order("starts_at");
  if (error) { list.innerHTML='<div class="empty-state">Bookings could not be loaded.</div>'; console.warn(error.message); return; }
  const rows=data||[]; $("#bookingCount").textContent=rows.length;
  if (!rows.length) { list.innerHTML='<div class="empty-state">You have no bookings yet.<br><br>Explore approved teachers and available classes.</div>'; return; }
  const ids=[...new Set(rows.map(v=>v.teacher_id))];
  const { data: profiles }=await supabaseClient.from("profiles").select("id, full_name").in("id",ids);
  const names=new Map((profiles||[]).map(v=>[v.id,v.full_name||"Teacher"]));
  list.innerHTML=rows.map(v=>{const dt=new Date(v.starts_at);const status=String(v.status||'pending').toLowerCase();const label={pending:'Awaiting teacher',accepted:'Approved',rejected:'Declined',cancelled:'Cancelled',completed:'Completed'}[status]||status;const note=status==='accepted'?'Your teacher approved this class. Check the date and time below.':status==='pending'?'Your request has been sent. Waiting for the teacher to respond.':status==='cancelled'?'This booking was cancelled.':status==='rejected'?'The teacher could not accept this request.':'Class status updated.';return `<div class="booking-row"><div class="avatar">${escapeHtml((names.get(v.teacher_id)||"T").slice(0,1))}</div><div class="booking-info"><strong>${escapeHtml(v.subject)}</strong><p>${escapeHtml(names.get(v.teacher_id)||"Teacher")} · ${escapeHtml(dt.toLocaleString())} · ${v.duration_minutes} min</p><b>₹${Math.round(v.amount_paise/100).toLocaleString("en-IN")}</b><p class="booking-status-note">${escapeHtml(note)}</p></div><span class="status ${status==='accepted'?'status-approved':''}">${escapeHtml(label)}</span></div>`;}).join("");
}
async function loadStudentDashboard() {
  const { data: { user } } = await supabaseClient.auth.getUser();
  if (!user) return;
  $('#studentWelcomeName').textContent = $('#profileName').textContent || 'Student';
  $('#studentBookingUpdates').innerHTML = '<p class="fine-print">Refreshing booking updates…</p>';
  const { data: rows, error } = await supabaseClient.from('bookings')
    .select('id, teacher_id, subject, starts_at, duration_minutes, amount_paise, status')
    .eq('student_id', user.id).order('starts_at', { ascending: true }).limit(100);
  if (error) {
    $('#studentBookingUpdates').innerHTML = '<div class="empty-state">Booking updates could not be loaded. Please refresh and try again.</div>';
    $('#studentUpcomingClasses').innerHTML = '';
    return;
  }
  const bookings = rows || [];
  const count = status => bookings.filter(row => String(row.status).toLowerCase() === status).length;
  $('#studentBookingTotal').textContent = bookings.length;
  $('#studentPendingTotal').textContent = count('pending');
  $('#studentAcceptedTotal').textContent = count('accepted');
  $('#studentCompletedTotal').textContent = count('completed');
  const teacherIds = [...new Set(bookings.map(row => row.teacher_id).filter(Boolean))];
  const { data: profiles } = teacherIds.length
    ? await supabaseClient.from('profiles').select('id, full_name').in('id', teacherIds)
    : { data: [], error: null };
  const names = new Map((profiles || []).map(row => [row.id, row.full_name || 'Teacher']));
  const updates = [...bookings].sort((a,b) => new Date(b.starts_at)-new Date(a.starts_at)).slice(0,8);
  $('#studentBookingUpdates').innerHTML = updates.map(row => {
    const status = String(row.status || 'pending').toLowerCase();
    const label = {pending:'Awaiting teacher',accepted:'Approved',rejected:'Declined',cancelled:'Cancelled',completed:'Completed'}[status] || status;
    const message = status === 'accepted' ? 'Your teacher approved this class.' : status === 'pending' ? 'Waiting for the teacher to respond.' : status === 'cancelled' ? 'This request was cancelled.' : status === 'rejected' ? 'The teacher could not accept this request.' : 'Class status updated.';
    return '<article class="teacher-data-row"><div><strong>'+escapeHtml(row.subject)+' · '+escapeHtml(label)+'</strong><p>'+escapeHtml(names.get(row.teacher_id)||'Teacher')+' · '+escapeHtml(new Date(row.starts_at).toLocaleString())+'</p><p>'+escapeHtml(message)+'</p></div></article>';
  }).join('') || '<div class="empty-state">You have not requested a class yet. Find a teacher to get started.</div>';
  const upcoming = bookings.filter(row => String(row.status).toLowerCase() === 'accepted' && new Date(row.starts_at).getTime() >= Date.now());
  $('#studentUpcomingClasses').innerHTML = upcoming.map(row => '<article class="teacher-data-row"><div><strong>'+escapeHtml(row.subject)+'</strong><p>'+escapeHtml(names.get(row.teacher_id)||'Teacher')+' · '+escapeHtml(new Date(row.starts_at).toLocaleString())+' · '+Number(row.duration_minutes||0)+' min</p></div><span class="status status-approved">Approved</span></article>').join('') || '<div class="empty-state">No upcoming approved classes yet. Approved classes will appear here.</div>';
}

function navigate(page) {
  const pages = {explore:"#exploreSection",bookings:"#bookingsSection",ai:"#aiSection",teacherHome:"#teacherHomeSection",studentDashboard:"#studentDashboardSection"};
  Object.entries(pages).forEach(([key, selector]) => { $(selector).hidden = key !== page; });
  $("#profileSection").hidden = page !== "profile";
  $("#adminWorkspace").hidden = page !== "admin";
  document.querySelectorAll(".nav-item").forEach(item => item.classList.toggle("active", item.dataset.page === page));
  window.scrollTo({top:0,behavior:"smooth"});
  if (page === "bookings") renderBookings();
  if (page === "teacherHome") loadTeacherDashboard();
  if (page === "studentDashboard") loadStudentDashboard();
  if (page === "admin") { showAdminView(window.activeAdminView || "overview"); loadAdminOverview(); }
}

$("#searchInput").addEventListener("input", renderTutors);
$("#subjectChips").addEventListener("click", event => {
  const chip = event.target.closest("[data-subject]");
  if (!chip) return;
  activeSubject = chip.dataset.subject;
  document.querySelectorAll(".chip").forEach(item => item.classList.toggle("active", item === chip));
  renderTutors();
  renderBookings();
});
document.addEventListener("click", event => {
  const item = event.target.closest("[data-page]");
  if (!item) return;
  const page = item.dataset.page;
  if (!page) return;
  event.preventDefault();
  navigate(page);
});

$("#bookingForm").addEventListener("submit", async event => {
  if (event.submitter?.value === "cancel") return;
  event.preventDefault();
  const slotId = $("#classTime").value;
  if (!currentTutor || !availableSlots.some(v => v.id === slotId)) return;
  const button = $("#confirmBooking");
  button.disabled = true; button.textContent = "Confirming…";
  try {
    const { data: { user } } = await supabaseClient.auth.getUser();
    if (!user) throw new Error("Please sign in again.");
    const { error } = await supabaseClient.rpc("create_class_booking", { p_availability_id: slotId });
    if (error) throw error;
    $("#bookingDialog").close();
    await renderBookings(); navigate("bookings");
    showToast("Booking request sent to the teacher.");
  } catch (error) {
    showToast(error.message || "Booking could not be completed.");
    await loadAvailableSlots();
  } finally {
    button.textContent = "Request this class";
    button.disabled = !availableSlots.some(v => v.id === $("#classTime").value);
  }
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
  const teacherFields = $('#signupTeacherFields');
  const isTeacherSignup = signup && $('#authRole').value === 'Teacher';
  teacherFields.hidden = !isTeacherSignup;
  ['signupTeacherHeadline','signupTeacherSubjects','signupTeacherQualifications','signupTeacherExperience','signupTeacherRate'].forEach(id => {
    const field = document.getElementById(id);
    field.required = isTeacherSignup;
  });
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
    if ($('#adminPanel')) $('#adminPanel').hidden = true;
    if ($('#adminNavItem')) $('#adminNavItem').hidden = true;
    $('#profileAvatar').textContent = 'G';
    $('#authOpenBtn').textContent = 'Sign in';
    $('#authOpenBtn').title = 'Sign in to your account';
    $('#signupShortcut').hidden = false;
    $('#accountDetails').hidden = true;
    $('#teacherTopNav').textContent = 'Become a Teacher';
    $('#teacherTopNav').dataset.page = 'profile';
    $('#teacherHomeSection').hidden = true;
    $('#teacherHomeNavItem').hidden = true;
    $('#exploreSection').hidden = false;
    $('.hero').hidden = false; $('.stats').hidden = false; $('.feature-strip').hidden = false;
    $('#exploreNavItem').hidden = false;
    $('#bookingsNavItem').hidden = false;
    $('#aiNavItem').hidden = false;
    $('#heroTitle').innerHTML = 'Your Personal<br>Learning Partner<br><em>— Powered by AI</em>';
    $('#heroDescription').textContent = 'Book expert teachers for live online classes or get instant help from our AI Tutor — anytime, anywhere.';
    $('#headerSignOutBtn').hidden = true;
    return;
  }
  const rawRole = profile?.role || user.app_metadata?.role || user.user_metadata?.role || (user.id === 'bab08e0e-c492-4a7e-808e-2c32a7869a3d' ? 'admin' : '');
  const role = String(rawRole).trim().toLowerCase();
  const name = role === 'admin' ? 'Admin' : (profile?.full_name || user.user_metadata?.full_name || 'AcharyaVana AI user');
  const displayRole = role === 'teacher' ? 'Teacher' : role === 'student' ? 'Student' : role === 'admin' ? 'Admin' : 'Profile is being prepared';
  $('#profileName').textContent = name;
  $('#profileEmail').textContent = user.email || '';
  $('#profileRole').textContent = displayRole;
  $('#accountFullName').textContent = name;
  $('#accountEmail').textContent = user.email || 'Not available';
  $('#accountType').textContent = displayRole;
  $('#accountStatus').textContent = user.email_confirmed_at ? 'Email confirmed' : 'Email confirmation pending';
  $('#accountDetails').hidden = false;
  const isTeacher = role === 'teacher';
  const isAdmin = role === 'admin';
  const isStudent = role === 'student';
  $('#adminWorkspace').hidden = !isAdmin;
  $('#adminNavItem').hidden = !isAdmin;
  $('#exploreNavItem').hidden = isTeacher || isAdmin;
  $('#bookingsNavItem').hidden = isTeacher || isAdmin;
  $('#aiNavItem').hidden = isTeacher || isAdmin;
  if (isAdmin) {
    $('.hero').hidden = true; $('.stats').hidden = true; $('.feature-strip').hidden = true;
    $('#exploreSection').hidden = true; $('#teacherHomeSection').hidden = true;
  }
  $('#teacherTopNav').textContent = isTeacher ? 'Teacher workspace' : 'Become a Teacher';
  $('#teacherTopNav').dataset.page = isTeacher ? 'teacherHome' : 'profile';
  $('#teacherHomeNavItem').hidden = !isTeacher;
  $('#studentDashboardNavItem').hidden = !isStudent;
  $('#studentDashboardSection').hidden = !isStudent;
  $('#exploreNavItem').hidden = isTeacher || isAdmin;
  $('#teacherHomeSection').hidden = !isTeacher;
  $('.hero').hidden = isTeacher; $('.stats').hidden = isTeacher; $('.feature-strip').hidden = isTeacher;
  $('#exploreSection').hidden = isTeacher;
  if (isTeacher) navigate('teacherHome');
  if (isStudent) navigate('studentDashboard');
  if (isAdmin) navigate('admin');
  $('#bookingsNavItem').hidden = isTeacher;
  $('#aiNavItem').hidden = isTeacher;
  if (isTeacher) {
    $('#heroTitle').innerHTML = 'Your Teaching<br>Workspace<br><em>— Grow with us</em>';
    $('#heroDescription').textContent = 'Manage your teaching profile, approval status and class availability from one place.';
  } else {
    $('#heroTitle').innerHTML = 'Your Personal<br>Learning Partner<br><em>— Powered by AI</em>';
    $('#heroDescription').textContent = 'Book expert teachers for live online classes or get instant help from our AI Tutor — anytime, anywhere.';
  }
  if ($('#adminNavItem')) $('#adminNavItem').hidden = !isAdmin;
  $('#profileAvatar').textContent = name.trim().charAt(0).toUpperCase();
  $('#authOpenBtn').textContent = name;
  $('#authOpenBtn').title = `Signed in as ${name} · ${user.email || ''}`;
  $('#signupShortcut').hidden = true;
  $('#accountDetails').hidden = false;
  $('#headerSignOutBtn').hidden = false;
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
  const resolvedRole = String(profile?.role || user.app_metadata?.role || user.user_metadata?.role || (user.id === 'bab08e0e-c492-4a7e-808e-2c32a7869a3d' ? 'admin' : '')).trim().toLowerCase();
  await loadTeacherProfile(user, profile);
  if (resolvedRole === 'teacher') await loadTeacherDashboard(user);
  if (resolvedRole === 'admin') {
    $('#adminNavItem').hidden = false;
    $('#adminWorkspace').hidden = false;
    navigate('admin');
    await loadAdminOverview();
    await loadAdminApplications();
  }
}


 

const adminPageInfo={overview:['Platform overview','Monitor activity and manage the AcharyaVana AI platform.'],approvals:['Teacher approvals','Review teaching profiles before they become bookable.'],users:['User management','View registered student and teacher accounts.'],bookings:['Booking management','Review class bookings recorded on the platform.'],payments:['Payments & revenue','Payment processing, commission and settlements.'],teachers:['Teacher management','Browse teacher profiles and verification status.'],ai:['AI Tutor management','Manage usage, access and premium entitlements.'],reviews:['Reviews & reports','Moderate feedback, complaints and reports.'],announcements:['Announcements','Prepare platform notices for students and teachers.'],settings:['Platform settings','Manage protected platform configuration.']};
function showAdminView(view){if(!adminPageInfo[view])view='overview';window.activeAdminView=view;document.querySelectorAll('[data-admin-view]').forEach(panel=>panel.hidden=panel.dataset.adminView!==view);document.querySelectorAll('[data-admin-page]').forEach(button=>button.classList.toggle('active',button.dataset.adminPage===view));$('#adminPageTitle').textContent=adminPageInfo[view][0];$('#adminPageSubtitle').textContent=adminPageInfo[view][1];if(view==='approvals')loadAdminApplications();if(view==='users')loadAdminUsers();if(view==='bookings')loadAdminBookings();if(view==='teachers')loadAdminTeachers();if(view==='payments')loadAdminSubscriptions();}
$('#adminWorkspace')?.addEventListener('click',event=>{const nav=event.target.closest('[data-admin-page]');if(nav){showAdminView(nav.dataset.adminPage);return;}const refresh=event.target.closest('[data-admin-refresh]');if(refresh){if(refresh.dataset.adminRefresh==='users')loadAdminUsers();if(refresh.dataset.adminRefresh==='bookings')loadAdminBookings();if(refresh.dataset.adminRefresh==='teachers')loadAdminTeachers();if(refresh.dataset.adminRefresh==='payments')loadAdminSubscriptions();}});
async function loadAdminOverview(){
 if(!supabaseClient)return;const set=(id,v)=>{const e=$(id);if(e)e.textContent=v;},q=(table,col,val)=>supabaseClient.from(table).select('id',{count:'exact',head:true}).eq(col,val);
 const [u,st,ta,ad,b,p,a,c,x,tp,sub,sa,sp]=await Promise.all([supabaseClient.from('profiles').select('id',{count:'exact',head:true}),q('profiles','role','student'),q('profiles','role','teacher'),q('profiles','role','admin'),supabaseClient.from('bookings').select('id',{count:'exact',head:true}),q('bookings','status','pending'),q('bookings','status','accepted'),q('bookings','status','completed'),q('bookings','status','cancelled'),supabaseClient.from('teacher_profiles').select('user_id,verified,review_rejected'),supabaseClient.from('subscriptions').select('id',{count:'exact',head:true}),q('subscriptions','status','active'),q('subscriptions','status','pending')]);
 const count=r=>r.error?'Unavailable':(r.count??0);
 [['#adminTotalUsers',u],['#adminStudentUsers',st],['#adminTeacherUsers',ta],['#adminAdminUsers',ad],['#adminTotalBookings',b],['#adminPendingBookings',p],['#adminAcceptedBookings',a],['#adminCompletedBookings',c],['#adminCancelledBookings',x],['#adminTotalSubscriptions',sub],['#adminActiveSubscriptions',sa],['#adminPendingSubscriptions',sp]].forEach(([id,r])=>set(id,count(r)));
 if(!tp.error){const rows=tp.data||[],approved=rows.filter(r=>r.verified).length,pending=rows.filter(r=>!r.verified&&!r.review_rejected).length,rejected=rows.filter(r=>!r.verified&&r.review_rejected).length;set('#adminTotalTeachers',approved);set('#adminOverviewPending',pending);set('#adminRejectedTeachers',rejected);const el=$('#adminPriorityList');if(el)el.innerHTML='<p>Pending teacher applications: <b>'+pending+'</b></p><p>Approved teacher profiles: <b>'+approved+'</b></p><p>Rejected applications: <b>'+rejected+'</b></p><p>Pending class bookings: <b>'+count(p)+'</b></p><button class="primary-btn" type="button" data-admin-page="approvals">Review teacher applications →</button>';}else{set('#adminTotalTeachers','Unavailable');set('#adminOverviewPending','Unavailable');set('#adminRejectedTeachers','Unavailable');}
 const errs=[u,st,ta,ad,b,p,a,c,x,sub,sa,sp].filter(r=>r.error);set('#adminDataStatus',errs.length?'Some metrics are unavailable. Check admin read permissions.':'Live database metrics · refreshed just now');
}
async function loadAdminUsers(){
 const target=$('#adminUsersList');if(!target||!supabaseClient)return;target.textContent='Loading user records…';
 const [users,students,teachers,admins]=await Promise.all([supabaseClient.from('profiles').select('id,full_name,email,role,created_at').order('created_at',{ascending:false}).limit(500),supabaseClient.from('profiles').select('id',{count:'exact',head:true}).eq('role','student'),supabaseClient.from('profiles').select('id',{count:'exact',head:true}).eq('role','teacher'),supabaseClient.from('profiles').select('id',{count:'exact',head:true}).eq('role','admin')]);
 if(users.error){target.textContent='User records are unavailable under current administrator permissions.';return;}const rows=users.data||[],stat=(name,r)=>'<article class="admin-mini-stat"><b>'+(r.error?'Unavailable':r.count??0)+'</b><span>'+name+'</span></article>';
 target.innerHTML='<div class="admin-mini-grid">'+stat('Students',students)+stat('Teacher accounts',teachers)+stat('Administrators',admins)+'</div><div class="admin-toolbar"><input class="form-control" id="adminUserSearch" type="search" placeholder="Search name, email or role"></div><div id="adminUserRows">'+(rows.map(r=>'<article class="admin-data-row"><div><b>'+escapeHtml(r.full_name||'Unnamed account')+'</b><p>'+escapeHtml(r.email||'Email unavailable')+' · '+escapeHtml(r.role||'Role pending')+'</p></div><small>'+escapeHtml(r.created_at?new Date(r.created_at).toLocaleDateString():'Date unavailable')+'</small></article>').join('')||'<p>No user records found.</p>')+'</div><p class="admin-muted">Showing '+rows.length+' most recent accounts (maximum 500).</p>';
 $('#adminUserSearch')?.addEventListener('input',e=>{const q=e.target.value.trim().toLowerCase();$('#adminUserRows').querySelectorAll('.admin-data-row').forEach(r=>r.hidden=!r.textContent.toLowerCase().includes(q));});
}
async function loadAdminBookings(){
 const target=$('#adminBookingsList');if(!target||!supabaseClient)return;target.textContent='Loading booking records…';
 const [result,pending,accepted,completed,cancelled]=await Promise.all([supabaseClient.from('bookings').select('id,student_id,teacher_id,subject,starts_at,duration_minutes,amount_paise,status').order('created_at',{ascending:false}).limit(500),supabaseClient.from('bookings').select('id',{count:'exact',head:true}).eq('status','pending'),supabaseClient.from('bookings').select('id',{count:'exact',head:true}).eq('status','accepted'),supabaseClient.from('bookings').select('id',{count:'exact',head:true}).eq('status','completed'),supabaseClient.from('bookings').select('id',{count:'exact',head:true}).eq('status','cancelled')]);
 if(result.error){target.textContent='Booking records unavailable. Check admin read permissions.';return;}const rows=result.data||[],stat=(n,r)=>'<article class="admin-mini-stat"><b>'+(r.error?'Unavailable':r.count??0)+'</b><span>'+n+'</span></article>';
 target.innerHTML='<div class="admin-mini-grid">'+stat('Pending',pending)+stat('Accepted',accepted)+stat('Completed',completed)+stat('Cancelled',cancelled)+'</div><div class="admin-toolbar"><input class="form-control" id="adminBookingSearch" type="search" placeholder="Search subject, status or booking ID"></div><div id="adminBookingRows">'+(rows.map(r=>'<article class="admin-data-row"><div><b>'+escapeHtml(r.subject||'Class booking')+'</b><p>'+escapeHtml(new Date(r.starts_at).toLocaleString())+' · '+Number(r.duration_minutes||0)+' min · '+escapeHtml(r.status||'Status unavailable')+'</p><small>'+escapeHtml(r.id)+'</small></div><strong>₹'+Math.round((Number(r.amount_paise)||0)/100).toLocaleString('en-IN')+'</strong></article>').join('')||'<p>No booking records found.</p>')+'</div><p class="admin-muted">Showing '+rows.length+' recent bookings (maximum 500). Values are booked class amounts, not confirmed payments.</p>';
 $('#adminBookingSearch')?.addEventListener('input',e=>{const q=e.target.value.trim().toLowerCase();$('#adminBookingRows').querySelectorAll('.admin-data-row').forEach(r=>r.hidden=!r.textContent.toLowerCase().includes(q));});
}
async function loadAdminTeachers(){
 const target=$('#adminTeachersList');if(!target||!supabaseClient)return;target.textContent='Loading teacher records…';const {data,error}=await supabaseClient.from('teacher_profiles').select('user_id,headline,subjects,verified,review_rejected').order('headline').limit(500);if(error){target.textContent='Teacher records unavailable.';return;}
 const rows=data||[],ids=rows.map(r=>r.user_id),pr=ids.length?await supabaseClient.from('profiles').select('id,full_name,email').in('id',ids):{data:[]},names=new Map((pr.data||[]).map(r=>[r.id,r])),approved=rows.filter(r=>r.verified).length,pending=rows.filter(r=>!r.verified&&!r.review_rejected).length,rejected=rows.filter(r=>!r.verified&&r.review_rejected).length;
 target.innerHTML='<div class="admin-mini-grid"><article class="admin-mini-stat"><b>'+rows.length+'</b><span>Total profiles</span></article><article class="admin-mini-stat"><b>'+approved+'</b><span>Approved</span></article><article class="admin-mini-stat"><b>'+pending+'</b><span>Pending</span></article><article class="admin-mini-stat"><b>'+rejected+'</b><span>Rejected</span></article></div>'+(rows.map(r=>{const p=names.get(r.user_id)||{},state=r.verified?'Approved':r.review_rejected?'Rejected':'Pending';return '<article class="admin-data-row"><div><b>'+escapeHtml(p.full_name||'Teacher')+'</b><p>'+escapeHtml(p.email||'Email unavailable')+' · '+escapeHtml(r.headline||'Teaching profile')+' · '+escapeHtml((r.subjects||[]).join(', '))+'</p></div><span class="admin-status '+(r.verified?'approved':r.review_rejected?'rejected':'pending')+'">'+state+'</span></article>';}).join('')||'<p>No teacher profiles found.</p>');
}
async function loadAdminSubscriptions(){
 const target=$('#adminPaymentsData');if(!target||!supabaseClient)return;target.textContent='Loading subscription records…';const [result,active,pending]=await Promise.all([supabaseClient.from('subscriptions').select('id,student_id,plan_code,status,starts_at,ends_at,created_at').order('created_at',{ascending:false}).limit(500),supabaseClient.from('subscriptions').select('id',{count:'exact',head:true}).eq('status','active'),supabaseClient.from('subscriptions').select('id',{count:'exact',head:true}).eq('status','pending')]);
 if(result.error){target.textContent='Subscription records unavailable under current admin permissions.';return;}const ids=[...new Set((result.data||[]).map(r=>r.student_id).filter(Boolean))],pr=ids.length?await supabaseClient.from('profiles').select('id,full_name,email').in('id',ids):{data:[]},names=new Map((pr.data||[]).map(r=>[r.id,r]));
 target.innerHTML='<div class="admin-mini-grid"><article class="admin-mini-stat"><b>'+(active.error?'Unavailable':active.count??0)+'</b><span>Active subscriptions</span></article><article class="admin-mini-stat"><b>'+(pending.error?'Unavailable':pending.count??0)+'</b><span>Pending subscriptions</span></article></div>'+(result.data||[]).map(r=>{const p=names.get(r.student_id)||{};return '<article class="admin-data-row"><div><b>'+escapeHtml(p.full_name||p.email||'Student account')+'</b><p>'+escapeHtml(r.plan_code||'Plan unspecified')+' · '+escapeHtml(r.status||'Status unavailable')+'</p></div></article>';}).join('')||'<p class="admin-muted">No subscription records yet.</p>';
}
async function loadAdminApplications() {
  const message = $('#adminMessage');
  const list = $('#adminApplicationList');
  if (!supabaseClient || !list) return;
  message.textContent = 'Loading teacher applications…';
  list.innerHTML = '';
  const { data: rows, error } = await supabaseClient
    .from('teacher_profiles')
    .select('user_id, headline, qualifications, subjects, experience_years, hourly_rate_paise, verified, review_rejected, bio')
    .order('headline', { ascending: true });
  if (error) {
    console.warn('Admin applications:', error.message);
    message.textContent = 'Could not load applications. Check the admin role and teacher_profiles permissions.';
    return;
  }
  const applications = rows || [];
  const ids = applications.map(row => row.user_id);
  let profiles = [];
  if (ids.length) {
    const result = await supabaseClient.from('profiles').select('id, full_name, email').in('id', ids);
    if (result.error) {
      console.warn('Admin teacher names:', result.error.message);
      message.textContent = 'Applications loaded, but teacher names could not be retrieved.';
    } else profiles = result.data || [];
  }
  const profileById = new Map(profiles.map(profile => [profile.id, profile]));
  const enriched = applications.map(row => ({ ...row, profile: profileById.get(row.user_id) || {} }));
  const pending = enriched.filter(row => !row.verified && !row.review_rejected).length;
  $('#adminPendingCount').textContent = pending;
  $('#adminApprovedCount').textContent = enriched.filter(row => row.verified).length;
  $('#adminRejectedCount').textContent = enriched.filter(row => row.review_rejected).length;
  window.adminTeacherApplications = enriched;
  renderAdminApplications();
  if (!message.textContent.startsWith('Applications loaded')) {
    message.textContent = enriched.length ? 'Review applications below. Only administrators can approve or reject teachers.' : 'No teacher applications have been submitted yet.';
  }
}

function renderAdminApplications() {
  const list = $('#adminApplicationList');
  if (!list) return;
  const query = ($('#adminSearch')?.value || '').trim().toLowerCase();
  const status = $('#adminStatusFilter')?.value || 'pending';
  const rows = (window.adminTeacherApplications || []).filter(row => {
    const state = row.verified ? 'approved' : row.review_rejected ? 'rejected' : 'pending';
    const text = [row.profile.full_name, row.profile.email, row.headline, row.qualifications, row.bio, ...(row.subjects || [])].join(' ').toLowerCase();
    return (status === 'all' || status === state) && text.includes(query);
  });
  if (!rows.length) {
    list.innerHTML = '<div class="empty-state">No applications match this filter.</div>';
    return;
  }
  list.innerHTML = rows.map(row => {
    const state = row.verified ? 'Approved' : row.review_rejected ? 'Rejected' : 'Pending review';
    const stateClass = row.verified ? 'approved' : row.review_rejected ? 'rejected' : 'pending';
    const name = row.profile.full_name || 'Teacher applicant';
    const rate = (Number(row.hourly_rate_paise || 0) / 100).toLocaleString('en-IN');
    return `<article class="admin-application">
      <div class="admin-card-head"><div><h3>${escapeHtml(name)}</h3><p>${escapeHtml(row.profile.email || row.user_id)}</p></div><span class="admin-status ${stateClass}">${state}</span></div>
      <h4>${escapeHtml(row.headline || 'Teaching profile')}</h4>
      <p><b>Subjects:</b> ${escapeHtml((row.subjects || []).join(', ') || 'Not specified')}</p>
      <p><b>Qualifications:</b> ${escapeHtml(row.qualifications || 'Not provided')}</p>
      <p><b>Experience:</b> ${Number(row.experience_years || 0)} years &nbsp; <b>Proposed rate:</b> ₹${rate}/hour</p>
      <p class="admin-bio">${escapeHtml(row.bio || 'No teaching bio provided.')}</p>
      <div class="admin-actions">
        <button class="primary-btn" type="button" data-admin-action="approve" data-teacher-id="${escapeHtml(row.user_id)}" ${row.verified ? 'disabled' : ''}>Approve</button>
        <button class="secondary-btn" type="button" data-admin-action="reject" data-teacher-id="${escapeHtml(row.user_id)}" ${row.review_rejected ? 'disabled' : ''}>Reject</button>
      </div>
    </article>`;
  }).join('');
}

async function updateTeacherReview(userId, action) {
  const button = document.querySelector(`[data-teacher-id="${CSS.escape(userId)}"][data-admin-action="${action}"]`);
  if (button) button.disabled = true;
  const payload = action === 'approve'
    ? { verified: true, review_rejected: false }
    : { verified: false, review_rejected: true };
  const { error, count } = await supabaseClient
    .from('teacher_profiles')
    .update(payload, { count: 'exact' })
    .eq('user_id', userId);
  if (error) {
    showToast(error.message || 'Could not update teacher review status.');
    if (button) button.disabled = false;
    return;
  }
  showToast(action === 'approve' ? 'Teacher approved.' : 'Teacher application rejected.');
  await loadAdminApplications();
}

$('#adminApplicationList')?.addEventListener('click', event => {
  const button = event.target.closest('[data-admin-action]');
  if (!button) return;
  updateTeacherReview(button.dataset.teacherId, button.dataset.adminAction);
});
$('#adminSearch')?.addEventListener('input', renderAdminApplications);
$('#adminStatusFilter')?.addEventListener('change', renderAdminApplications);
$('#refreshAdminBtn')?.addEventListener('click', loadAdminApplications);


async function loadTeacherAvailability(userId) {
  const { data, error } = await supabaseClient.from('teacher_availability')
    .select('id, starts_at, ends_at, is_booked').eq('teacher_id', userId)
    .gte('starts_at', new Date().toISOString()).order('starts_at').limit(20);
  const target = $('#teacherSlotList');
  if (!target) return;
  if (error) { target.textContent = 'Could not load your availability.'; return; }
  target.innerHTML = (data || []).map(slot => `<div class="booking-row">
    <div class="booking-info"><strong>${escapeHtml(new Date(slot.starts_at).toLocaleString())}</strong>
    <p>${escapeHtml(new Date(slot.ends_at).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'}))}</p></div>
    <span class="status">${slot.is_booked ? 'Booked' : 'Available'}</span>
    ${slot.is_booked ? '' : `<button class="secondary-btn remove-slot" data-id="${slot.id}" type="button">Remove</button>`}
  </div>`).join('') || '<p class="fine-print">No future slots added yet.</p>';
  target.querySelectorAll('.remove-slot').forEach(button => button.addEventListener('click', async () => {
    const { error: deleteError } = await supabaseClient.from('teacher_availability')
      .delete().eq('id', button.dataset.id).eq('teacher_id', userId).eq('is_booked', false);
    if (deleteError) { showToast('Could not remove this slot.'); return; }
    await loadTeacherAvailability(userId);
    showToast('Availability slot removed.');
  }));
}


document.querySelectorAll('[data-teacher-action]').forEach(button => button.addEventListener('click', async () => {
  const action = button.dataset.teacherAction;
  const targets = {bookings:'#teacherBookingsPanel',students:'#teacherStudentsPanel',earnings:'#teacherEarningsPanel',reviews:'#teacherReviewsPanel'};
  if (action === 'schedule' || action === 'profile') {
    navigate('profile');
    if (action === 'schedule') {
      const { data: { user } } = await supabaseClient.auth.getUser();
      if (user) await loadTeacherAvailability(user.id);
    }
    const target = $(action === 'schedule' ? '#teacherAvailabilityPanel' : '#teacherPanel');
    setTimeout(() => target?.scrollIntoView({behavior:'smooth',block:'start'}), 80);
    return;
  }
  const target = $(targets[action]);
  target?.scrollIntoView({behavior:'smooth',block:'start'});
}));

$('#availabilityDate')?.setAttribute('min', new Date().toISOString().slice(0,10));
$('#availabilityForm')?.addEventListener('submit', async event => {
  event.preventDefault();
  const message = $('#availabilityMessage');
  const date = $('#availabilityDate').value;
  const startTime = $('#availabilityStart').value;
  const endTime = $('#availabilityEnd').value;
  const { data: { user } } = await supabaseClient.auth.getUser();
  if (!user || !date || !startTime || !endTime) return;
  const startsAt = new Date(`${date}T${startTime}`);
  const endsAt = new Date(`${date}T${endTime}`);
  if (startsAt <= new Date() || endsAt <= startsAt) {
    message.textContent = 'Choose a future date and an end time after the start time.'; return;
  }
  const { error } = await supabaseClient.from('teacher_availability').insert({
    teacher_id: user.id, starts_at: startsAt.toISOString(), ends_at: endsAt.toISOString(), is_booked: false
  });
  if (error) {
    message.textContent = error.code === '23505' ? 'A slot already starts at this time.' : (error.message || 'Could not add availability.');
    return;
  }
  message.textContent = 'Availability added.';
  await loadTeacherAvailability(user.id);
  showToast('Your availability is now visible to students.');
});


async function loadTeacherDashboard(signedInUser) {
  const user = signedInUser || (await supabaseClient.auth.getUser()).data.user;
  if (!user || !supabaseClient) return;
  $('#teacherWelcomeName').textContent = $('#profileName').textContent || 'Teacher';
  const { data: teacherProfile, error: teacherError } = await supabaseClient.from('teacher_profiles')
    .select('verified, review_rejected').eq('user_id', user.id).maybeSingle();
  const approval = $('#teacherHomeApproval');
  if (teacherError) approval.textContent = 'Approval status unavailable';
  else if (!teacherProfile) approval.textContent = 'Complete your teacher profile to submit for review';
  else if (teacherProfile.verified) approval.textContent = 'Approved teacher · You can receive bookings';
  else if (teacherProfile.review_rejected) approval.textContent = 'Changes requested · Please review your profile';
  else approval.textContent = 'Pending administrator approval';
  const { data: rows, error } = await supabaseClient.from('bookings')
    .select('id, student_id, availability_id, subject, starts_at, duration_minutes, amount_paise, status')
    .eq('teacher_id', user.id).order('starts_at', { ascending: false }).limit(100);
  if (error) {
    $('#teacherBookingList').innerHTML = '<div class="empty-state">Bookings could not be loaded. Your account permissions may need an update.</div>';
    $('#teacherStudentsList').innerHTML = '<div class="empty-state">Student information is currently unavailable.</div>';
    console.warn('Teacher dashboard bookings:', error.message);
    return;
  }
  const bookings = rows || [];
  const now = Date.now();
  const upcoming = bookings.filter(row => new Date(row.starts_at).getTime() >= now && !['cancelled','rejected'].includes(String(row.status).toLowerCase()));
  const completed = bookings.filter(row => String(row.status).toLowerCase() === 'completed');
  const studentIds = [...new Set(bookings.map(row => row.student_id).filter(Boolean))];
  const { data: students } = studentIds.length
    ? await supabaseClient.from('profiles').select('id, full_name').in('id', studentIds)
    : { data: [], error: null };
  const studentNames = new Map((students || []).map(row => [row.id, row.full_name || 'Student']));
  $('#teacherUpcomingCount').textContent = upcoming.length;
  $('#teacherStudentCount').textContent = studentIds.length;
  $('#teacherCompletedCount').textContent = completed.length;
  const bookedValue = bookings.filter(row => !['cancelled','rejected'].includes(String(row.status).toLowerCase())).reduce((sum,row) => sum + (Number(row.amount_paise)||0),0);
  $('#teacherEarningsValue').textContent = '₹' + Math.round(bookedValue/100).toLocaleString('en-IN');
  $('#teacherEarningsNote').textContent = 'Total value of non-cancelled bookings: ₹' + Math.round(bookedValue/100).toLocaleString('en-IN') + '. This is not a payout balance; payment and settlement tracking will be added with the payments workflow.';
  $('#teacherBookingList').innerHTML = bookings.slice(0,20).map(row => {
    const date = new Date(row.starts_at);
    const pending = String(row.status).toLowerCase() === 'pending';
    return '<article class="teacher-data-row"><div><strong>'+escapeHtml(row.subject)+'</strong><p>'+escapeHtml(studentNames.get(row.student_id)||'Student')+' · '+escapeHtml(date.toLocaleString())+' · '+Number(row.duration_minutes||0)+' min</p></div><span class="status">'+escapeHtml(row.status||'Pending')+'</span>'+(pending ? '<div class="teacher-booking-actions"><button type="button" class="primary-btn teacher-booking-respond" data-booking-id="'+escapeHtml(row.id)+'" data-decision="accepted">Approve</button><button type="button" class="secondary-btn teacher-booking-respond" data-booking-id="'+escapeHtml(row.id)+'" data-decision="cancelled">Cancel request</button></div>' : '')+'</article>';
  }).join('') || '<div class="empty-state">No student bookings yet. Keep your availability up to date to receive requests.</div>';
  $('#teacherBookingList').querySelectorAll('.teacher-booking-respond').forEach(button => button.addEventListener('click', async () => {
    const decision = button.dataset.decision;
    const bookingId = button.dataset.bookingId;
    const buttons = $('#teacherBookingList').querySelectorAll('[data-booking-id="'+bookingId+'"]');
    buttons.forEach(item => item.disabled = true);
    try {
      const { error: responseError } = await supabaseClient.rpc('teacher_respond_to_booking', {
        p_booking_id: bookingId, p_decision: decision
      });
      if (responseError) throw responseError;
      showToast(decision === 'accepted' ? 'Class request approved.' : 'Class request cancelled.');
      await loadTeacherDashboard(user);
      await loadTeacherAvailability(user.id);
    } catch (error) {
      showToast(error.message || 'Could not update this class request.');
      buttons.forEach(item => item.disabled = false);
    }
  }));
  $('#teacherStudentsList').innerHTML = (students||[]).map(row => '<article class="teacher-data-row"><div><strong>'+escapeHtml(row.full_name||'Student')+'</strong><p>Booked classes: '+bookings.filter(b=>b.student_id===row.id).length+'</p></div></article>').join('') || '<div class="empty-state">Your student list will appear when students book your classes.</div>';
}

async function loadTeacherProfile(user, profile) {
  const panel = $('#teacherPanel');
  if (!panel) return;
  const role = String(profile?.role || user?.app_metadata?.role || user?.user_metadata?.role || '').trim().toLowerCase();
  const isTeacher = role === 'teacher';
  panel.hidden = !isTeacher;
  if (!isTeacher || !supabaseClient) return;
  const { data: savedProfile, error } = await supabaseClient
    .from('teacher_profiles')
    .select('headline, qualifications, subjects, experience_years, hourly_rate_paise, verified, bio')
    .eq('user_id', user.id)
    .maybeSingle();
  let data = savedProfile;
  if (!error && !data) {
    const draft = user.user_metadata?.teacher_profile;
    if (draft && draft.headline && draft.qualifications && Array.isArray(draft.subjects) && draft.subjects.length) {
      const payload = {
        user_id: user.id, headline: draft.headline, subjects: draft.subjects,
        qualifications: draft.qualifications, experience_years: Number(draft.experience_years) || 0,
        hourly_rate_paise: Math.max(0, Number(draft.hourly_rate_rupees) || 0) * 100,
        bio: draft.bio || '', verified: false
      };
      const { data: created, error: createError } = await supabaseClient
        .from('teacher_profiles').insert(payload)
        .select('headline, qualifications, subjects, experience_years, hourly_rate_paise, verified, bio')
        .single();
      if (createError) {
        $('#teacherProfileMessage').textContent = 'Your account is ready, but the teaching details could not be saved yet: ' + createError.message;
        console.warn('Initial teacher profile creation:', createError.message);
      } else data = created;
    }
  }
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
  $('#teacherAvailabilityPanel').hidden = !data.verified;
  if (data.verified) loadTeacherAvailability(user.id);
  $('#saveTeacherProfile').disabled = !!data.verified;
  if (data.verified) {
    $('#teacherProfileMessage').textContent = 'Your profile has been approved. Contact support if you need to change it.';
  }
}

$('#teacherProfileForm')?.addEventListener('submit', async event => {
  event.preventDefault();
  const form = event.currentTarget;
  const button = $('#saveTeacherProfile');
  const message = $('#teacherProfileMessage');
  if (!supabaseClient) { message.textContent = 'Connection unavailable. Refresh the page and try again.'; return; }
  if (!form.reportValidity()) return;
  button.disabled = true;
  message.textContent = 'Saving your teaching profile…';
  try {
    const { data: { user }, error: authError } = await supabaseClient.auth.getUser();
    if (authError) throw authError;
    if (!user) throw new Error('Your session has expired. Please sign in again.');
    const subjects = $('#teacherSubjects').value.split(',').map(s => s.trim()).filter(Boolean).slice(0, 20);
    if (!subjects.length) throw new Error('Enter at least one subject. Separate multiple subjects with commas.');
    const rateRupees = Number($('#teacherRate').value);
    const experience = Number($('#teacherExperience').value);
    if (!Number.isInteger(rateRupees) || rateRupees < 0 || rateRupees > 100000 ||
        !Number.isInteger(experience) || experience < 0 || experience > 60) {
      throw new Error('Check the experience (0–60 years) and hourly rate (₹0–₹100,000).');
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
    if (!payload.headline) throw new Error('Enter your professional headline.');
    if (!payload.qualifications) throw new Error('Enter your qualifications.');
    const { data: existing, error: readError } = await supabaseClient
      .from('teacher_profiles').select('user_id, verified').eq('user_id', user.id).maybeSingle();
    if (readError) throw readError;
    if (existing?.verified) throw new Error('Your profile is already approved. Contact support if you need to change it.');
    const result = existing
      ? await supabaseClient.from('teacher_profiles').update(payload).eq('user_id', user.id)
      : await supabaseClient.from('teacher_profiles').insert(payload);
    if (result.error) throw result.error;
    $('#teacherApprovalStatus').textContent = 'Pending review';
    $('#teacherApprovalStatus').classList.remove('approved');
    $('#teacherAvailabilityPanel').hidden = true;
    message.textContent = 'Profile saved successfully. It is awaiting administrator review and is not yet bookable.';
    showToast('Teacher profile submitted for review.');
  } catch (error) {
    console.error('Teacher profile submission failed:', error);
    message.textContent = error?.message || 'Could not save the teacher profile. Please try again.';
  } finally {
    button.disabled = false;
  }
});

$('#authOpenBtn').addEventListener('click', async () => {
  if (!supabaseClient) return openAuth();
  const { data: { user } } = await supabaseClient.auth.getUser();
  if (user) navigate('profile'); else openAuth();
});
$('#authCloseBtn').addEventListener('click', () => authDialog.close());
authModeBtn.addEventListener('click', () => setAuthMode(authMode === 'signin' ? 'signup' : 'signin'));
$('#authRole')?.addEventListener('change', () => {
  if (authMode === 'signup') setAuthMode('signup');
});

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
      redirectTo: 'https://acharyavana-ai.vercel.app/'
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
      const teacherProfile = role === 'Teacher' ? {
        headline: $('#signupTeacherHeadline').value.trim(),
        subjects: $('#signupTeacherSubjects').value.split(',').map(value => value.trim()).filter(Boolean).slice(0, 20),
        qualifications: $('#signupTeacherQualifications').value.trim(),
        experience_years: Number($('#signupTeacherExperience').value) || 0,
        hourly_rate_rupees: Number($('#signupTeacherRate').value) || 0,
        bio: $('#signupTeacherBio').value.trim()
      } : null;
      if (role === 'Teacher' && (!teacherProfile.headline || !teacherProfile.subjects.length || !teacherProfile.qualifications)) {
        throw new Error('Please complete the teaching headline, subjects and qualifications.');
      }
      const { data, error } = await supabaseClient.auth.signUp({
        email,
        password,
        options: {
          data: { full_name: fullName, role, ...(teacherProfile ? { teacher_profile: teacherProfile } : {}) },
          emailRedirectTo: 'https://acharyavana-ai.vercel.app/'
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

async function signOutCurrentDevice() {
  if (!supabaseClient) return;
  const buttons = [$('#signOutBtn'), $('#headerSignOutBtn')].filter(Boolean);
  buttons.forEach(button => { button.disabled = true; button.textContent = 'Signing out…'; });
  try {
    const { error } = await supabaseClient.auth.signOut({ scope: 'local' });
    if (error) throw error;
    renderSignedInUser(null, null);
    navigate('explore');
    showToast('You have signed out of this device.');
  } catch (error) {
    showToast(error.message || 'Could not sign out. Please try again.');
  } finally {
    buttons.forEach(button => { button.disabled = false; button.textContent = 'Sign out'; });
  }
}
$('#signOutBtn').addEventListener('click', signOutCurrentDevice);
$('#headerSignOutBtn').addEventListener('click', signOutCurrentDevice);

$('#recoveryForm')?.addEventListener('submit', async event => {
  event.preventDefault();
  const password = $('#recoveryPassword').value;
  const confirm = $('#recoveryConfirmPassword').value;
  const message = $('#recoveryMessage');
  const submit = $('#recoverySubmitBtn');
  if (password.length < 8) { message.textContent = 'Use at least 8 characters.'; return; }
  if (password !== confirm) { message.textContent = 'The passwords do not match.'; return; }
  submit.disabled = true;
  message.textContent = 'Updating your password…';
  try {
    const { error } = await supabaseClient.auth.updateUser({ password });
    if (error) throw error;
    $('#recoveryDialog').close();
    $('#authPassword').value = '';
    authMessage.textContent = 'Password updated. Sign in using your new password.';
    showToast('Password updated successfully.');
    openAuth();
  } catch (error) {
    message.textContent = error.message || 'Password could not be updated. Reopen the latest reset email link and try again.';
  } finally {
    submit.disabled = false;
  }
});
$('#recoveryCloseBtn')?.addEventListener('click', () => $('#recoveryDialog').close());

if (supabaseClient) {
  supabaseClient.auth.onAuthStateChange((event, _session) => {
    // Defer profile lookup to avoid doing additional Supabase work inside the auth callback.
    if (event === 'PASSWORD_RECOVERY') {
      setTimeout(() => {
        $('#recoveryMessage').textContent = 'Choose a new password for your account.';
        $('#recoveryPassword').value = '';
        $('#recoveryConfirmPassword').value = '';
        $('#recoveryDialog').showModal();
      }, 0);
      return;
    }
    setTimeout(() => refreshAuthState(), 0);
  });
  refreshAuthState();
  renderTutors();
}
