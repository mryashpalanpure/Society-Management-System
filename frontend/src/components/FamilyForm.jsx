import { Button, Field } from './ui';

export const MAX_MEMBERS = 15;

export const emptyFamilyValues = () => ({
  mobile: '',
  headName: '',
  members: [],
  emergencyName: '',
  emergencyRelation: '',
  emergencyMobile: '',
});

/** Prefills the form from a stored user (profile editing). */
export const valuesFromUser = (user) => ({
  mobile: user?.mobile || '',
  headName: user?.family?.headName || '',
  members: (user?.family?.members || []).map((m) => ({
    name: m.name,
    age: String(m.age),
    relation: m.relation,
  })),
  emergencyName: user?.emergencyContact?.name || '',
  emergencyRelation: user?.emergencyContact?.relation || '',
  emergencyMobile: user?.emergencyContact?.mobile || '',
});

/**
 * Controlled family section: compulsory mobile, head of family, member rows (name/age/relation)
 * and the compulsory emergency contact. `children` renders under the mobile field (OTP controls).
 */
export default function FamilyForm({ values, onChange, errors = {}, children }) {
  const setMember = (index, patch) =>
    onChange({ members: values.members.map((m, i) => (i === index ? { ...m, ...patch } : m)) });
  const addMember = () =>
    onChange({ members: [...values.members, { name: '', age: '', relation: '' }] });
  const removeMember = (index) =>
    onChange({ members: values.members.filter((_, i) => i !== index) });

  return (
    <div className="space-y-6">
      <div>
        <Field
          label="Mobile number"
          type="tel"
          inputMode="numeric"
          maxLength={10}
          autoComplete="tel-national"
          placeholder="10-digit mobile"
          value={values.mobile}
          error={errors.mobile}
          onChange={(e) => onChange({ mobile: e.target.value.replace(/\D/g, '') })}
        />
        {children}
      </div>

      <fieldset className="space-y-4">
        <legend className="font-display text-lg font-bold">Family details</legend>
        <Field
          label="Head of family"
          value={values.headName}
          error={errors.headName}
          onChange={(e) => onChange({ headName: e.target.value })}
        />
        {values.members.map((member, i) => {
          const rowErrors = errors.members?.[i] || {};
          return (
            <div
              key={i}
              className="grid gap-3 rounded-xl bg-ink-50 p-3 sm:grid-cols-[1fr_90px_1fr_auto] sm:items-start"
            >
              <Field
                label={`Member ${i + 1} name`}
                value={member.name}
                error={rowErrors.name}
                onChange={(e) => setMember(i, { name: e.target.value })}
              />
              <Field
                label={`Member ${i + 1} age`}
                type="number"
                min={0}
                max={120}
                value={member.age}
                error={rowErrors.age}
                onChange={(e) => setMember(i, { age: e.target.value })}
              />
              <Field
                label={`Member ${i + 1} relation`}
                placeholder="Wife, Son…"
                value={member.relation}
                error={rowErrors.relation}
                onChange={(e) => setMember(i, { relation: e.target.value })}
              />
              <Button
                variant="ghost"
                className="sm:mt-7"
                aria-label={`Remove member ${i + 1}`}
                onClick={() => removeMember(i)}
              >
                Remove
              </Button>
            </div>
          );
        })}
        <Button
          variant="secondary"
          onClick={addMember}
          disabled={values.members.length >= MAX_MEMBERS}
        >
          + Add family member
        </Button>
      </fieldset>

      <fieldset className="space-y-4">
        <legend className="font-display text-lg font-bold">Emergency contact (compulsory)</legend>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field
            label="Emergency contact name"
            value={values.emergencyName}
            error={errors.emergency?.name}
            onChange={(e) => onChange({ emergencyName: e.target.value })}
          />
          <Field
            label="Emergency contact relation"
            value={values.emergencyRelation}
            error={errors.emergency?.relation}
            onChange={(e) => onChange({ emergencyRelation: e.target.value })}
          />
          <Field
            label="Emergency contact number"
            type="tel"
            inputMode="numeric"
            maxLength={10}
            value={values.emergencyMobile}
            error={errors.emergency?.mobile}
            onChange={(e) => onChange({ emergencyMobile: e.target.value.replace(/\D/g, '') })}
          />
        </div>
      </fieldset>
    </div>
  );
}
