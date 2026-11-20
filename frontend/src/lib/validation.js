/** Client-side validation. Mirrors the backend rules so users get instant feedback. */
export const MOBILE_REGEX = /^[6-9]\d{9}$/;
export const PASSWORD_REGEX = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,64}$/;
export const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const UTR_REGEX = /^[A-Za-z0-9]{8,30}$/;
export const IFSC_REGEX = /^[A-Z]{4}0[A-Z0-9]{6}$/i;

export const validateMobile = (value, label = 'Mobile number') => {
  if (!value) return `${label} is required`;
  return MOBILE_REGEX.test(value) ? '' : `${label} must be a valid 10-digit Indian number`;
};

export const validatePassword = (value) => {
  if (!value) return 'Password is required';
  return PASSWORD_REGEX.test(value)
    ? ''
    : 'Use 8+ characters with upper & lower case, a number and a special character';
};

export const validateEmail = (value) => {
  if (!value) return 'Email is required';
  return EMAIL_REGEX.test(value) ? '' : 'Enter a valid email address';
};

export const validateRequired = (value, label, min = 2) =>
  !value || value.trim().length < min ? `${label} is required` : '';

export const validateUtr = (value) => {
  if (!value) return 'Transaction / UTR id is required';
  return UTR_REGEX.test(value) ? '' : 'UTR must be 8-30 letters or digits';
};

function validateMembers(members) {
  const errors = {};
  members.forEach((member, i) => {
    const row = {};
    if (!member.name?.trim()) row.name = 'Name is required';
    const age = Number(member.age);
    if (member.age === '' || Number.isNaN(age) || age < 0 || age > 120) row.age = 'Age 0-120';
    if (!member.relation?.trim()) row.relation = 'Relation is required';
    if (Object.keys(row).length) errors[i] = row;
  });
  return errors;
}

/**
 * Validates the resident family section: compulsory mobile, head of family,
 * member rows and the compulsory emergency contact.
 */
export function validateFamilyForm(values) {
  const errors = {};
  const mobileError = validateMobile(values.mobile);
  if (mobileError) errors.mobile = mobileError;
  const head = validateRequired(values.headName, 'Head of family');
  if (head) errors.headName = head;

  const memberErrors = validateMembers(values.members || []);
  if (Object.keys(memberErrors).length) errors.members = memberErrors;

  const emergency = {};
  const emName = validateRequired(values.emergencyName, 'Emergency contact name');
  if (emName) emergency.name = emName;
  const emRelation = validateRequired(values.emergencyRelation, 'Relation');
  if (emRelation) emergency.relation = emRelation;
  const emMobile = validateMobile(values.emergencyMobile, 'Emergency number');
  if (emMobile) emergency.mobile = emMobile;
  else if (values.emergencyMobile === values.mobile)
    emergency.mobile = 'Must differ from your own number';
  if (Object.keys(emergency).length) errors.emergency = emergency;
  return errors;
}

export const hasErrors = (errors) => Object.keys(errors).length > 0;

/** Turns the flat form state into the API payload shape. */
export const familyPayload = (values) => ({
  mobile: values.mobile,
  family: {
    headName: values.headName.trim(),
    members: values.members.map((m) => ({
      name: m.name.trim(),
      age: Number(m.age),
      relation: m.relation.trim(),
    })),
  },
  emergencyContact: {
    name: values.emergencyName.trim(),
    relation: values.emergencyRelation.trim(),
    mobile: values.emergencyMobile,
  },
});
