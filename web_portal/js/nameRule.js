// Name rule
const NameRule = {
  MAX: 50,

  // Name parts problem
  problem(firstName, lastName) {
    const first = String(firstName || '').trim();
    const last = String(lastName || '').trim();
    if (!first || !last) return 'Please enter your first name and last name.';
    if (first.length > NameRule.MAX || last.length > NameRule.MAX) {
      return `First and last name must be at most ${NameRule.MAX} characters each.`;
    }
    return '';
  },
};
