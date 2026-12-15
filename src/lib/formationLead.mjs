// LSWA-ACADEMY-006 — pure validation and CRM mapping; no network or persistence.
// NOT a live endpoint. Enable only after isolated integration tests, persistent rate limiting,
// atomic idempotency, privacy review and release approval.
export function prepareTrainingLead(raw) {
  const fail=(field)=>({ok:false,field});
  if (!raw || typeof raw!=="object" || Array.isArray(raw)) return fail("payload");
  const courses={"ai-professional":"AI Professional","ai-automation":"AI Automation","ai-web-design":"AI Web Design","collaborazioni":"Docenze e collaborazioni"};
  const profiles=["professionista","privato","azienda","ente"];
  const clean=(v)=>typeof v==="string"?v.trim():"";
  const course=clean(raw.course), profile=clean(raw.profile), name=clean(raw.name), email=clean(raw.email).toLowerCase(), organization=clean(raw.organization), goal=clean(raw.goal);
  if (!Object.hasOwn(courses,course)) return fail("course");
  if (!profiles.includes(profile)) return fail("profile");
  if (name.length<2 || name.length>100 || /[\u0000-\u001f\u007f]/.test(name)) return fail("name");
  if (email.length>254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || /[\u0000-\u001f\u007f]/.test(email)) return fail("email");
  if (organization.length>150 || /[\u0000-\u001f\u007f]/.test(organization)) return fail("organization");
  if (course==="collaborazioni" && (!["azienda","ente"].includes(profile) || organization.length<2)) return fail("organization");
  if (["azienda","ente"].includes(profile) && organization.length<2) return fail("organization"); // LSWA-ACADEMY-011: companies and public bodies are always identified
  if (goal.length>500 || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(goal)) return fail("goal");
  if (raw.privacyNoticeAcknowledged!==true) return fail("privacy");
  if (raw.website!==undefined && (typeof raw.website!=="string" || raw.website.trim()!=="")) return fail("honeypot");
  return {ok:true,lead:{business_name:organization||"Contatto formazione",contact_name:name,email,sector:"altro",service_interest:"Formazione · "+courses[course],status:"nuovo",priority:"media",source:"altro",problem_detected:[],estimated_value:0,archived:false,notes:JSON.stringify({origin:"formazione",version:1,course,profile,goal,privacyNoticeAcknowledged:true,marketingOptIn:false})}};
}
