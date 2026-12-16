// js/units.js
// Unit conversions. Data is ALWAYS stored in metric (kg, cm, km).
// These functions convert only for display and for reading what the user typed.
// Rounding (2 decimals) happens only for display, never before storing.

export const KG_PER_LB = 0.45359237;   // exact, by definition
export const KM_PER_MI = 1.609344;     // exact, by definition
export const CM_PER_IN = 2.54;         // exact, by definition

// Round to 2 decimals for display and drop trailing zeros: 80.50 -> "80.5", 180.00 -> "180"
export function fmt(n) {
  if (n === null || n === undefined || n === '') return '';
  return String(Math.round(Number(n) * 100) / 100);
}

// ---- weight ----
export const weightUnit = (unitSystem) => (unitSystem === 'imperial' ? 'lb' : 'kg');
export function kgToDisplay(kg, unitSystem) {
  if (kg === null || kg === undefined) return null;
  return unitSystem === 'imperial' ? kg / KG_PER_LB : kg;
}
export function displayToKg(value, unitSystem) {
  return unitSystem === 'imperial' ? value * KG_PER_LB : value;
}

// ---- distance ----
export const distanceUnit = (unitSystem) => (unitSystem === 'imperial' ? 'mi' : 'km');
export function kmToDisplay(km, unitSystem) {
  if (km === null || km === undefined) return null;
  return unitSystem === 'imperial' ? km / KM_PER_MI : km;
}
export function displayToKm(value, unitSystem) {
  return unitSystem === 'imperial' ? value * KM_PER_MI : value;
}

// ---- height ----
// cm -> { ft, inches } with inches rounded to 2 decimals (and 12 in rolled into the next foot)
export function cmToFtIn(cm) {
  if (cm === null || cm === undefined) return { ft: null, inches: null };
  const totalIn = cm / CM_PER_IN;
  let ft = Math.floor(totalIn / 12);
  let inches = Math.round((totalIn - ft * 12) * 100) / 100;
  if (inches >= 12) { ft += 1; inches = 0; }
  return { ft, inches };
}
export function ftInToCm(ft, inches) {
  return ((Number(ft) || 0) * 12 + (Number(inches) || 0)) * CM_PER_IN;
}

// Age from birth year (approximate: the exact birthday is not stored)
export function ageFromBirthYear(birthYear, today = new Date()) {
  if (!birthYear) return null;
  return today.getFullYear() - birthYear;
}

// Read a number typed by the user. Blank -> null. Not a number -> NaN.
export function parseInput(text) {
  const t = String(text ?? '').trim().replace(',', '.');
  if (t === '') return null;
  return Number(t);
}
