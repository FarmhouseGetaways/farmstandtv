/* How many stands in the live directory are actually in Ramona.

   The directory also carries stands in Alpine, Poway, and Santa Ysabel.
   Those stay on the map. They are not part of "Ramona, which is home to
   N farm stands."

   A stand counts when its city is Ramona, or when the address names
   Ramona immediately before the state. "Ramona St" in another city does
   not count. "2176 Ramona St, Ramona, CA" does.
*/

export const STAND_COUNT_TOKEN = "{{RAMONA_STAND_COUNT}}";

const RAMONA_CITY = /\bramona\s*,?\s*(ca|california)\b/i;

export function isRamonaStand(stand) {
  if (!stand || typeof stand !== "object") return false;
  const city = String(stand.city || "").trim();
  if (city) return /^ramona$/i.test(city);
  return RAMONA_CITY.test(String(stand.address || ""));
}

export function countRamonaStands(data) {
  const stands = Array.isArray(data) ? data : (data && data.stands) || [];
  let n = 0;
  for (const stand of stands) if (isRamonaStand(stand)) n += 1;
  return n;
}

/* "1 farm stand sits" when the directory ever shrinks to one.
   Every other count keeps the plural the sentences are written in. */
export function applyStandCount(html, count) {
  const n = Number(count);
  if (!Number.isInteger(n) || n < 1) return String(html);
  const phrase = n === 1 ? "1 farm stand" : n + " farm stands";
  const sitting = n === 1 ? "1 farm stand sits" : n + " farm stands sit";
  return String(html)
    .split(STAND_COUNT_TOKEN + " farm stands sit")
    .join(sitting)
    .split(STAND_COUNT_TOKEN + " farm stands")
    .join(phrase);
}
