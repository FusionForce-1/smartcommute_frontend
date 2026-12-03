// Operator profile rules
// Operator profile rules
const OperatorProfileRules = (() => {
  const FRANCHISE_NUMBER = /^(\d{2}-\d{5}|\d{4}-\d{7})$/;
  const CONTACT_NUMBER = /^09\d{9}$/;

  return {
    // Franchise problem
    franchiseProblem: (value) =>
      (value && !FRANCHISE_NUMBER.test(value)
        ? 'Franchise number must look like 23-28051 or 2003-0900460.'
        : ''),

    // Franchise proof problem
    proofProblem: (file) => {
      if (!file) return 'Upload your franchise certificate, CPC or company ID (JPEG, PNG or PDF).';
      const okType = ['image/jpeg', 'image/png', 'application/pdf'].includes(file.type)
        || /\.(jpe?g|png|pdf)$/i.test(file.name || '');
      if (!okType) return 'Franchise proof must be a JPEG, PNG or PDF file.';
      if (file.size > 5 * 1024 * 1024) return 'Franchise proof must be 5 MB or smaller.';
      return '';
    },

    // Contact problem
    contactProblem: (value) =>
      (value && !CONTACT_NUMBER.test(value)
        ? 'Contact number must start with 09 and have 11 digits, like 09171234567.'
        : ''),
  };
})();
