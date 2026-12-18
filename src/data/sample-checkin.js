// Made-up check-in guide and stay for the check-in tutorial (18 Dec 2026): not every property has its guide set up yet.
// Shown only while the tutorial runs. The passcode is made up too, so a real one is never on screen during it.
const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
// The "#" lets the page add its picture width to the address without breaking it
const picture = (words, fill) => ({ url: 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="640" height="400"><rect width="640" height="400" fill="${fill}"/><text x="320" y="210" text-anchor="middle" font-family="sans-serif" font-size="34" fill="#6b7280">${words}</text></svg>`) + '#' });

export const sampleGuide = () => [
  { title: 'Arrive at the building', text: 'Go to the guardhouse and give your name and unit no.', link: '', images: [picture('Sample photo', '#eceef1')], video: null },
  { title: 'Collect your access card', text: 'It is in the key box beside the lift lobby.', link: '', images: [], video: picture('Sample video', '#dfe3e8') },
  { title: 'Open your door', text: 'Enter your door passcode, then press #.', link: '', images: [], video: null }
];

export function sampleStay(today = new Date()) {
  const arrival = iso(today), departure = iso(new Date(today.getFullYear(), today.getMonth(), today.getDate() + 90));
  return { firstName: 'Sample', property: 'Sample Residence', unit: 'A-10-01', status: 'Confirmed', arrival, departure, nights: 90, longTerm: true,
    bookingNo: 'T-SAMPLE', today: arrival, door: { passcode: '000000', expires: departure } };
}
