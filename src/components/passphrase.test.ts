import { describe, it, expect } from 'vitest';
import { weakPassphraseReason } from './AddPersonDialog';

describe('passphrases a person holding the phone could guess', () => {
  it('refuses the person’s own name, in any case or spacing', () => {
    expect(weakPassphraseReason('Amma1234', 'Amma')).toMatch(/name/);
    expect(weakPassphraseReason('my name is a m m a', 'Amma')).toMatch(/name/); // spacing it out is still the name
    expect(weakPassphraseReason('hello AMMA there', 'amma')).toMatch(/name/);
  });
  it('refuses one repeated character and short numbers', () => {
    expect(weakPassphraseReason('aaaaaaaa', 'Appa')).toMatch(/repeated/);
    expect(weakPassphraseReason('12345678', 'Appa')).toBeTruthy();
    expect(weakPassphraseReason('20240101', 'Appa')).toMatch(/number/);
  });
  it('refuses the first guesses anyone would try', () => {
    expect(weakPassphraseReason('password123', 'Appa')).toMatch(/first/);
    expect(weakPassphraseReason('Alcove rocks', 'Appa')).toMatch(/first/);
  });
  it('accepts an ordinary short sentence', () => {
    expect(weakPassphraseReason('the mango tree by the gate', 'Appa')).toBeNull();
    expect(weakPassphraseReason('394817265093', 'Appa')).toBeNull(); // twelve digits is allowed
  });
});
