// Repair status in plain words (the PMS statuses stay the same: New, In progress, Completed, Cancelled)
export const repairWord = s => (s === 'Completed' ? 'Done' : s === 'In progress' ? 'Being fixed' : s === 'Cancelled' ? 'Cancelled' : 'Reported');
export const repairTone = s => (s === 'Completed' ? 'green' : s === 'In progress' ? 'amber' : '');
export const repairSentence = s => (s === 'Completed' ? 'This repair is done.' : s === 'In progress' ? 'Our team is working on this now. We add photos as the job goes.'
  : s === 'Cancelled' ? 'This job was cancelled.' : 'Widebed has your report and will start soon.');
