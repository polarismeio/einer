import {profileTemplate, templatePayload} from "./profile-template.js";
import { jobLink } from './job.js';
import { connection, browserIdentity } from "./connection.js";

export async function backendConnection(value) {
  const result = await connection(value, "astra-session");
  if (value !== undefined) await chrome.runtime.sendMessage({type: "astra-session-changed"}).catch(() => {});
  return result;
}

export async function signIn(email, password) {
  const identity = await request(null, "/api/auth/login", JSON.stringify({email, password, session_type: "bearer"}), "application/json");
  const session = {token: identity.access_token, email: identity.email};
  try {
    await checkBackend(session);
    await backendConnection(session);
    await connection(null, "pdf-server");
  } catch (error) {
    await request(session, "/api/auth/logout", "{}", "application/json").catch(() => {});
    throw error;
  }
}

export async function signOut() {
  const session = await backendConnection();
  if (session) {
    try { await request(session, "/api/auth/logout", "{}", "application/json"); }
    catch (error) { if (error.status !== 401) throw error; }
  }
  await backendConnection(null);
}
export const currentSession = config => request(config, "/api/auth/session");

export async function requireAccess() {
  try {
    const config = await backendConnection();
    if (!config) {
      globalThis.dispatchEvent?.(new Event("astra-access-lost"));
      throw Object.assign(new Error("Sign in to Astra to use Einer."), {status:401});
    }
    const identity = await currentSession(config);
    await checkBackend(config);
    if ((await backendConnection())?.token !== config.token) throw new Error("Your session changed. Sign in again.");
    return identity;
  } catch (error) {
    throw error;
  }
}

async function request(config, path, file, contentType = "application/pdf", scoped = true) {
  const browser = !scoped || path.startsWith("/api/auth/") ? null : await browserIdentity();
  let response;
  try {
    response = await fetch("https://e-astra.duckdns.org" + path, {
      method: file ? "POST" : "GET",
      headers: { ...(browser && {"X-Einer-Browser": browser}), ...(config && { Authorization: "Bearer " + config.token }), "X-Astra-Request": "1", ...(file && { "Content-Type": contentType }) },
      body: file, credentials: "omit", redirect: "error", signal: AbortSignal.timeout(180000),
    });
  } catch { throw new Error("Could not reach the Einer server. Check your internet connection and try again."); }
  if (response.status === 401) {
    const error = new Error(path === "/api/auth/login" ? "Incorrect Astra email or password." : "Your session expired. Sign in to Astra in Settings.");
    if (config && (await backendConnection())?.token === config.token) globalThis.dispatchEvent?.(new Event("astra-access-lost"));
    error.status = 401;
    throw error;
  }
  if (response.status === 403) {
    if (config && (await backendConnection())?.token === config.token) globalThis.dispatchEvent?.(new Event("astra-access-lost"));
    const error = new Error("This Astra account does not have access to Einer.");
    error.status = 403;
    throw error;
  }
  if (response.status === 429) throw new Error("Too many sign-in attempts. Try again in a few minutes.");
  if (path === "/jobs" && !response.ok) {
    throw new Error(response.status === 400 ? "Choose a valid job URL of up to 2,000 characters." : "Could not save the job to Notion. Check the server connection and try again.");
  }
  if ((response.status === 409 || response.status === 422) && path.startsWith("/profiles/")) {
    const error = await response.json().catch(() => ({}));
    throw new Error(error.detail || "Could not update this profile. Please retry.");
  }
  if (!response.ok && (path.startsWith("/google/") || path.startsWith("/drive/") || path.startsWith("/gmail/") || path.startsWith("/jobs/") || path.startsWith("/resume/"))) {
    const error = await response.json().catch(() => ({}));
    throw new Error(error.detail || "Could not update the Google connection. Try again.");
  }
  if (response.status === 422 && path === "/applications/extract-posting") {
    throw new Error("Paste one complete job description including the job title.");
  }
  if (response.status === 422) throw new Error("Text unavailable. Enter the details manually.");
  if (response.status === 501 && path === "/linkedin-pdfs/openai") return request(config, "/linkedin-pdfs", file);
  if (response.status === 502 || response.status === 503) {
    const error = await response.json().catch(() => ({}));
    throw new Error(error.detail || "Profile processing unavailable. Choose the file again to retry.");
  }
  if (!response.ok) throw new Error("PDF server returned HTTP " + response.status + ".");
  return response.json();
}

export const checkBackend = config => request(config, "/health");
export async function uploadPdf(config, file) {
  const result = await request(config, "/linkedin-pdfs/openai", file);
  const hash = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
  return {...result, sourceDigest: Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, "0")).join("")};
}

export async function readWorkLinks(profile) {
  const config = await backendConnection();
  if (!config) throw new Error("Sign in to Astra first.");
  const links = await request(config, "/profiles/work-links?profile_id="+encodeURIComponent(profile.id), null, "application/json", profile.browserScoped === true);
  if ((await backendConnection())?.token !== config.token || typeof links?.github !== "string" || typeof links?.website !== "string") throw new Error("Profile links unavailable.");
  return links;
}

export async function saveRemoteProfile(profile) {
  const config = await backendConnection();
  if (!config) throw new Error("Sign in to Astra to save your profile.");
  return request(config, "/profiles/save", JSON.stringify({
    city:profile.city, applicationAnswers:profile.applicationAnswers, github:profile.github, website:profile.website,
    addressLine:profile.addressLine || "", postalCode:profile.postalCode || "",
    id: profile.id, sourceDigest: profile.sourceDigest || null,
    ...(!profile.serverSaved && {legacyIdentity: profile.legacyIdentity || {fullName: profile.name || profile.linkedin?.fullName || "", title: profile.title, location: profile.location}}),
    fullName: profile.name, title: profile.title, location: profile.location,
    phone: profile.phone || "", phoneCountry: profile.phoneCountry || "", phoneCountryCode: profile.phoneCountryCode || "", email: profile.email || "", linkedinUrl: profile.linkedinUrl || "", workHistory: profile.workHistory || [],
    education: (profile.education || []).map(entry => ({...entry, gpa: entry.gpa || ""})),
  }), "application/json", profile.browserScoped === true);
}

export async function removeRemoteProfile(profile) {
  const config = await backendConnection();
  if (!config) throw new Error("Sign in to Astra to remove your profile.");
  return request(config, "/profiles/remove", JSON.stringify({id: profile.id,
    ...(profile.legacyIdentity || {fullName: profile.name || profile.linkedin?.fullName || "", title: profile.title, location: profile.location}),
  }), "application/json", profile.browserScoped === true);
}

export async function saveJob(url) {
  const config = await backendConnection();
  if (!config) throw new Error("Sign in to Astra in Settings to save jobs.");
  const result = await request(config, "/jobs", JSON.stringify({ url:jobLink(url) }), "application/json");
  return result.message;
}

export async function searchApplications(context, refresh = false) {
  const config = await backendConnection();
  if (!config) throw new Error("Sign in to Astra to see application history.");
  const result = await request(config, "/applications/search", JSON.stringify({
    url: jobLink(context.url), company: context.company || "", companyUrl: jobLink(context.companyUrl) || "", refresh,
  }), "application/json");
  if ((await backendConnection())?.token !== config.token) throw new Error("Your session changed. Sign in again.");
  return result;
}

export async function googleConnections() {
  const config = await backendConnection();
  if (!config) throw new Error("Sign in to Astra first.");
  return request(config, "/google/connections");
}

export async function googleConnectionAction(service, action) {
  if (!["drive", "gmail"].includes(service) || !["connect", "disconnect"].includes(action)) throw new Error("Invalid Google connection action.");
  const config = await backendConnection();
  if (!config) throw new Error("Sign in to Astra first.");
  const result = await request(config, "/google/" + action, JSON.stringify({service}), "application/json");
  if ((await backendConnection())?.token !== config.token) throw new Error("Your Astra session changed. Try again.");
  if (action === "connect") {
    const url = new URL(result.url);
    if (url.origin !== "https://accounts.google.com" || url.pathname !== "/o/oauth2/v2/auth") throw new Error("Unexpected Google authorization URL.");
    await chrome.tabs.create({url: url.href});
  }
  return result;
}

export async function resumeRequest(action = "", payload) {
  const config = await backendConnection();
  if (!config) throw new Error("Sign in to Astra first.");
  if (!["","/choose","/choose-folder","/download"].includes(action)) throw new Error("Invalid resume action.");
  const result = await request(config,"/drive/resume"+action,action ? JSON.stringify(payload || {}) : undefined,"application/json");
  if ((await backendConnection())?.token !== config.token) throw new Error("Your session changed. Try again.");
  return result;
}

export async function verificationCode(payload) {
 const config=await backendConnection();
 if(!config)throw Error('Sign in to Astra first.');
 const result=await request(config,'/gmail/greenhouse-code',JSON.stringify(payload),'application/json');
 if((await backendConnection())?.token!==config.token)throw Error('Your session changed. Try again.');
 return result;
}

export async function workdayLink(payload) {
 const config=await backendConnection();
 if(!config)throw Error('Sign in to Astra first.');
 const result=await request(config,'/gmail/workday-link',JSON.stringify(payload),'application/json');
 if((await backendConnection())?.token!==config.token)throw Error('Your session changed. Try again.');
 return result;
}

export async function notionJob(action,url) {
 if(!['status','add','remove'].includes(action))throw Error('Invalid job action.');
 const config=await backendConnection();if(!config)throw Error('Sign in to Astra in Settings.');
 const result=await request(config,action==='add'?'/jobs':'/jobs/'+action,JSON.stringify({url:jobLink(url)}),'application/json');
 if((await backendConnection())?.token!==config.token)throw Error('Your session changed. Retry after signing in.');
 return result;
}

export function requireFullPosting(posting){
 const text=posting?.description?.trim()||'';
 if(!posting?.company?.trim()||!posting.title?.trim()||text.length<100||
    /(?:\.{3}|…|(?:^|\n)\s*(?:read more|show more|see more|view full (?:job )?description))\s*(?:\nAnnual base salary: [^\n]+)?$/i.test(text))
  throw Error('Open the full job description, expand any shortened sections and try again.');
 if(text.length>150000)throw Error('The job description is too large. Nothing was sent.');
}

export async function tailoringRequest(action,payload) {
 if(action==='')requireFullPosting(payload);
 if(!['','/status','/download'].includes(action))throw Error('Invalid resume operation.');
 const config=await backendConnection();if(!config)throw Error('Sign in to Astra first.');
 if(action===''){
  const template=await profileTemplate(config.email,payload.profileId);
  if(template)payload={...payload,localTemplate:templatePayload(template)};
 }
 const result=await request(config,'/resume/tailor'+action,JSON.stringify(payload),'application/json');
 if(action==='/download'&&result.templateDigest){
  const template=await profileTemplate(config.email,result.profileId);
  if(template?.id!=='local-'+result.templateDigest)throw Error('The résumé template changed. Generate again.');
  delete result.templateDigest;
  delete result.profileId;
 }
 if((await backendConnection())?.token!==config.token)throw Error('Your session changed. Try again.');
 return result;
}

export async function applicationRequest(path,payload){
  if(!['/applications/extract-posting','/applications/form-answers','/applications/workday-screening','/applications/disability-options','/applications/map-questions','/applications/compensation','/applications/contract-question','/openai/usage','/applications/preferences','/applications/questions'].includes(path))throw Error('Invalid application operation.');
  const config=await backendConnection();
  if(!config?.token)throw Error('Sign in to Astra.');
  const response=await request(config,path,payload&&JSON.stringify(payload),'application/json');
  if((await backendConnection())?.token!==config.token)throw Error('Your session changed.');
  return response;
}

// The signed-in tab supplies the text. Astra never needs the site's cookies.
export async function recoverPostingText(target,url,progress){
  const [page]=await chrome.scripting.executeScript({target,func:expected=>
    location.href===expected?globalThis.einerJobDescription?.snapshot():null,args:[url]});
  if(!page?.result)return null;
  await progress?.('Extracting the job description with Astra…');
  const posting=await applicationRequest('/applications/extract-posting',page.result);
  const [verified]=await chrome.scripting.executeScript({
    target:{tabId:target.tabId,documentIds:[page.documentId]},
    func:(expected,data,posting)=>location.href===expected?globalThis.einerJobDescription?.accept(data,posting):null,
    args:[url,page.result,posting]
  });
  if(!verified?.result)throw Error('Job posting changed. Press Apply again.');
  return verified.result;
}
