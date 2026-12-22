import { describe, it, expect } from 'vitest';
import { weakPassphraseReason } from './AddPersonDialog';

describe('passphrases a person holding the phone could guess', () => {
  it('refuses the person’s own name, in any case or spacing', () => {
    expect(weakPassphraseReason('Mama1234', 'Mama')).toMatch(/name/);
    expect(weakPassphraseReason('my name is m a m a', 'Mama')).toMatch(/name/); // spacing it out is still the name
    expect(weakPassphraseReason('hello MAMA there', 'mama')).toMatch(/name/);
  });
  it('refuses one repeated character and short numbers', () => {
    expect(weakPassphraseReason('aaaaaaaa', 'Papa')).toMatch(/repeated/);
    expect(weakPassphraseReason('12345678', 'Papa')).toBeTruthy();
    expect(weakPassphraseReason('20240101', 'Papa')).toMatch(/number/);
  });
  it('refuses the first guesses anyone would try', () => {
    expect(weakPassphraseReason('password123', 'Papa')).toMatch(/first/);
    expect(weakPassphraseReason('Alcove rocks', 'Papa')).toMatch(/first/);
  });
  it('accepts an ordinary short sentence', () => {
    expect(weakPassphraseReason('the mango tree by the gate', 'Papa')).toBeNull();
    expect(weakPassphraseReason('394817265093', 'Papa')).toBeNull(); // twelve digits is allowed
  });
});
