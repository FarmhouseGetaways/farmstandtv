/* How many stands are in the live directory.

   That is the whole list: Ramona, and the stands in Alpine, Poway, and
   Santa Ysabel. The copy says "in and around Ramona" because the number
   is not Ramona's alone.
*/

export const STAND_COUNT_TOKEN = "{{STAND_COUNT}}";

export function countStands(data) {
  const stands = Array.isArray(data) ? data : (data && data.stands) || [];
  let n = 0;
  for (const stand of stands) {
    if (stand && typeof stand === "object") n += 1;
  }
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
