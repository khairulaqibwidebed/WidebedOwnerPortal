// Unit facts in plain words, shared by My units and the unit page: "1 bedroom", "550 sq ft", ...
const n = (v, one, many) => `${v} ${+v === 1 ? one : many}`;
export function unitFacts(u) {
  const d = u?.details || {}, out = [];
  if (d.bedrooms != null) out.push(n(d.bedrooms, 'bedroom', 'bedrooms'));
  if (d.bathrooms != null) out.push(n(d.bathrooms, 'bathroom', 'bathrooms'));
  if (d.sizeSqft) out.push(`${Number(d.sizeSqft).toLocaleString('en-US')} sq ft`);
  if (d.carParks != null) out.push(n(d.carParks, 'car park', 'car parks'));
  return out;
}
// The four big boxes on the unit page
export function unitBoxes(u) {
  const d = u?.details || {}, out = [];
  if (d.bedrooms != null) out.push({ icon: 'bed', value: d.bedrooms, label: +d.bedrooms === 1 ? 'Bedroom' : 'Bedrooms' });
  if (d.bathrooms != null) out.push({ icon: 'bath', value: d.bathrooms, label: +d.bathrooms === 1 ? 'Bathroom' : 'Bathrooms' });
  if (d.sizeSqft) out.push({ icon: 'size', value: `${Number(d.sizeSqft).toLocaleString('en-US')}`, label: 'Square feet' });
  if (d.carParks != null) out.push({ icon: 'car', value: d.carParks, label: +d.carParks === 1 ? 'Car park' : 'Car parks' });
  return out;
}
