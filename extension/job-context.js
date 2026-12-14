// Only structured job/company metadata is read; page text is never uploaded.
globalThis.einerJobContext = () => {
  let company = "", companyUrl = "", structured = false;
  const visit = value => {
    if (!value || typeof value !== "object") return;
    if (Array.isArray(value)) { value.slice(0,100).forEach(visit); return; }
    const types = Array.isArray(value["@type"]) ? value["@type"] : [value["@type"]];
    if (types.includes("JobPosting")) {
      structured = true;
      const organization = Array.isArray(value.hiringOrganization) ? value.hiringOrganization[0] : value.hiringOrganization;
      company = typeof organization === "string" ? organization : typeof organization?.name === "string" ? organization.name : "";
      companyUrl = typeof organization?.sameAs === "string" ? organization.sameAs : typeof organization?.url === "string" ? organization.url : "";
    }
    if (value["@graph"]) visit(value["@graph"]);
  };
  for (const script of Array.from(document.querySelectorAll('script[type="application/ld+json"]')).slice(0,20)) {
    if (script.textContent.length > 500000) continue;
    try { visit(JSON.parse(script.textContent)); } catch {}
    if (company) break;
  }
  const url = location.href;
  const isJob = structured || /(?:^|[#./_-])(?:apply|application|candidate|jobs?|careers|positions?|vacancies)(?:[./_?#-]|$)/i.test(location.hostname+location.pathname+location.hash.split('?')[0]);
  if(!company&&/^[a-z0-9-]+[.]zohorecruit[.]com$/i.test(location.host))
    company=document.querySelector('career-website-detail share-job[cx-prop-company-name]')?.getAttribute('cx-prop-company-name')||'';
  return {url, company:company.slice(0,200), companyUrl:companyUrl.slice(0,2000), isJob};
};
