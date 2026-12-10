// LinkedIn's PDF places the name in large type above the headline and location.
export function profileHeader(items) {
  const text = items.filter(item => item.str?.trim()).map(item => ({
    text: item.str.trim(), x: item.transform[4], y: item.transform[5], size: item.height,
  }));
  const name = text.reduce((largest, item) => !largest || item.size > largest.size ? item : largest, null);
  if (!name || name.size < 18) throw new Error("Profile header unavailable. Enter the details manually.");
  const lines = [];
  const column = text.filter(item => item.x >= name.x - 3 && item.y <= name.y + 2)
    .sort((a, b) => Math.abs(a.y - b.y) <= 2 ? a.x - b.x : b.y - a.y);
  for (const item of column) {
    const last = lines.at(-1);
    if (last && Math.abs(last.y - item.y) <= 2) last.text += " " + item.text;
    else lines.push({ ...item });
  }
  const details = [];
  for (const line of lines.slice(1)) {
    const previous = details.at(-1) || name;
    if (previous.y - line.y > previous.size * 2.2 ||
        /^(summary|experience|education|certifications|activity)$/i.test(line.text)) break;
    details.push(line);
  }
  const headlineSize = details[0]?.size;
  let locationStart = details.findIndex(line => line.size < headlineSize - 0.5);
  // Some LinkedIn exports use the same type size for headline and location.
  // Only split a separate, recognizably geographic final line; otherwise leave
  // ambiguous text in the headline for review instead of guessing a location.
  if (locationStart < 0 && details.length > 1) {
    const last = details.at(-1).text;
    if (/^(?:[\p{L} .’'-]+ (?:Bay Area|Metropolitan Area)|Greater [\p{L} .’'-]+ Area)$/u.test(last)) {
      locationStart = details.length - 1;
    }
  }
  return {
    fullName: lines[0].text,
    title: details.slice(0, locationStart < 0 ? undefined : locationStart).map(line => line.text).join(" "),
    location: locationStart < 0 ? "" : details.slice(locationStart).map(line => line.text).join(" "),
  };
}
