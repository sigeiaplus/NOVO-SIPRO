/**
 * Utility functions for SIPRO Code Generation (SIMADE & INEP) and Date Formatting
 */

/**
 * SIMADE Generation Rule (SIPRO Internal):
 * - Prefix is determined by year of birth (2010 -> 6/7, 2011 -> 7/8, 2012 -> 8/9, 2013 -> 9/10, 2014 -> 10/11, 2015 -> 11/12, 2016 -> 12/13, etc.)
 * - Formula: prefix = Math.max(6, year - 2004)
 * - If prefix has 1 digit, total SIMADE code length = 7 digits (prefix + 6-digit sequence). E.g.: 8123456
 * - If prefix has 2 digits, total SIMADE code length = 8 digits (prefix + 6-digit sequence). E.g.: 10123456
 */
export function generateSimadeCode(birthDateStr?: string): string {
  let birthYear = 2014; // Default if not provided

  if (birthDateStr) {
    const cleaned = birthDateStr.trim();
    // Check DD/MM/AAAA or AAAA-MM-DD
    const slashParts = cleaned.split('/');
    const dashParts = cleaned.split('-');

    if (slashParts.length === 3 && slashParts[2].length === 4) {
      birthYear = parseInt(slashParts[2], 10);
    } else if (dashParts.length === 3) {
      if (dashParts[0].length === 4) {
        birthYear = parseInt(dashParts[0], 10);
      } else if (dashParts[2].length === 4) {
        birthYear = parseInt(dashParts[2], 10);
      }
    } else if (cleaned.length === 8 && !isNaN(Number(cleaned))) {
      // DDMMAAAA
      birthYear = parseInt(cleaned.slice(4, 8), 10);
    }
  }

  if (isNaN(birthYear) || birthYear < 1900 || birthYear > 2030) {
    birthYear = 2014;
  }

  const prefixNum = Math.max(6, birthYear - 2004);
  const prefixStr = `${prefixNum}`;

  // 6 random unique digits sequence
  const sequence = Math.floor(100000 + Math.random() * 900000).toString();

  return `${prefixStr}${sequence}`;
}

/**
 * INEP Code Rule (SIPRO Internal):
 * - Length: 12 digits, starting with '1'.
 * - First 5 digits represent family group (e.g. 12345).
 * - Remaining 7 digits generated individually for the student.
 */
export function generateInepCode(familyPrefix?: string): string {
  let prefix = familyPrefix ? familyPrefix.trim() : '';

  if (!prefix || prefix.length < 5 || !prefix.startsWith('1')) {
    prefix = `1${Math.floor(1000 + Math.random() * 9000)}`;
  } else {
    prefix = prefix.slice(0, 5);
  }

  const individualDigits = Math.floor(1000000 + Math.random() * 9000000).toString();
  return `${prefix}${individualDigits}`;
}

/**
 * Formats a raw input value into DD/MM/AAAA automatically while typing
 */
export function formatMaskedDate(value: string): string {
  const digits = value.replace(/\D/g, '').slice(0, 8);
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4, 8)}`;
}

/**
 * Converts AAAA-MM-DD, ISO timestamps, or raw digits to DD/MM/AAAA
 */
export function formatDateToDisplay(dateStr?: string): string {
  if (!dateStr) return '';
  const trimmed = dateStr.trim();
  if (!trimmed) return '';

  // Handle ISO string or date string with T / space
  const dateOnly = trimmed.split('T')[0].split(' ')[0];

  if (dateOnly.includes('-')) {
    const parts = dateOnly.split('-');
    if (parts.length === 3) {
      if (parts[0].length === 4) {
        // YYYY-MM-DD -> DD/MM/YYYY
        return `${parts[2].padStart(2, '0')}/${parts[1].padStart(2, '0')}/${parts[0]}`;
      } else if (parts[2].length === 4) {
        // DD-MM-YYYY -> DD/MM/YYYY
        return `${parts[0].padStart(2, '0')}/${parts[1].padStart(2, '0')}/${parts[2]}`;
      }
    }
  }

  if (dateOnly.includes('/')) {
    const parts = dateOnly.split('/');
    if (parts.length === 3) {
      if (parts[0].length === 4) {
        // YYYY/MM/DD -> DD/MM/YYYY
        return `${parts[2].padStart(2, '0')}/${parts[1].padStart(2, '0')}/${parts[0]}`;
      }
      return `${parts[0].padStart(2, '0')}/${parts[1].padStart(2, '0')}/${parts[2]}`;
    }
  }

  if (dateOnly.length === 8 && !dateOnly.includes('/')) {
    return `${dateOnly.slice(0, 2)}/${dateOnly.slice(2, 4)}/${dateOnly.slice(4, 8)}`;
  }

  return dateOnly;
}

/**
 * Validates if string is a valid DD/MM/AAAA date
 */
export function isValidDateDDMMAAAA(dateStr: string): boolean {
  if (!dateStr) return false;
  const parts = dateStr.split('/');
  if (parts.length !== 3) return false;
  const day = parseInt(parts[0], 10);
  const month = parseInt(parts[1], 10);
  const year = parseInt(parts[2], 10);

  if (isNaN(day) || isNaN(month) || isNaN(year)) return false;
  if (month < 1 || month > 12) return false;
  if (day < 1 || day > 31) return false;
  if (year < 1920 || year > 2030) return false;

  return true;
}

/**
 * Formats a raw CEP string into 00000-000 automatically
 */
export function formatMaskedCep(value: string): string {
  const digits = value.replace(/\D/g, '').slice(0, 8);
  if (digits.length <= 5) return digits;
  return `${digits.slice(0, 5)}-${digits.slice(5, 8)}`;
}

export interface ViaCepResponse {
  logradouro?: string;
  bairro?: string;
  localidade?: string;
  uf?: string;
  erro?: boolean;
}

/**
 * Fetches real address details from ViaCEP API
 */
export async function fetchAddressByCep(rawCep: string): Promise<{
  logradouro: string;
  bairro: string;
  municipio: string;
  uf: string;
} | null> {
  const cleanCep = rawCep.replace(/\D/g, '');
  if (cleanCep.length !== 8) return null;

  try {
    const res = await fetch(`https://viacep.com.br/ws/${cleanCep}/json/`);
    if (!res.ok) return null;
    const data: ViaCepResponse = await res.json();
    if (data.erro) return null;

    return {
      logradouro: data.logradouro || '',
      bairro: data.bairro || '',
      municipio: data.localidade || '',
      uf: data.uf || 'MG',
    };
  } catch (err) {
    console.warn('Erro ao consultar ViaCEP:', err);
    return null;
  }
}
