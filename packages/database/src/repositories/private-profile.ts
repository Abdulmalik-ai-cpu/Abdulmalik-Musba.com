import type { QueryResultRow } from 'pg';
import type { SqlExecutor } from '../sql';

/**
 * Private personal data (§112). Kept apart from `person` so no public query can reach it by
 * accident: the public identity reader never joins this table, and only administrative callers
 * use these functions.
 */
export interface PrivatePersonalData {
  legalName: string | null;
  dateOfBirth: string | null;
  phone: string | null;
  postalAddress: string | null;
  emergencyContact: string | null;
  notes: string | null;
  updatedAt: Date;
}

interface PrivatePersonalDataRow extends QueryResultRow {
  legalName: string | null;
  dateOfBirth: string | null;
  phone: string | null;
  postalAddress: string | null;
  emergencyContact: string | null;
  notes: string | null;
  updatedAt: Date;
}

const PRIVATE_COLUMNS = `
  legal_name as "legalName",
  date_of_birth::text as "dateOfBirth",
  phone,
  postal_address as "postalAddress",
  emergency_contact as "emergencyContact",
  notes,
  updated_at as "updatedAt"
`;

export async function getPrivatePersonalData(db: SqlExecutor): Promise<PrivatePersonalData | null> {
  const result = await db.query<PrivatePersonalDataRow>(
    `select ${PRIVATE_COLUMNS} from private_personal_data limit 1`,
  );
  return result.rows[0] ?? null;
}

export async function savePrivatePersonalData(
  db: SqlExecutor,
  input: Omit<PrivatePersonalData, 'updatedAt'>,
): Promise<PrivatePersonalData> {
  const result = await db.query<PrivatePersonalDataRow>(
    `insert into private_personal_data
       (legal_name, date_of_birth, phone, postal_address, emergency_contact, notes)
     values ($1, $2, $3, $4, $5, $6)
     on conflict ((true)) do update
        set legal_name = excluded.legal_name,
            date_of_birth = excluded.date_of_birth,
            phone = excluded.phone,
            postal_address = excluded.postal_address,
            emergency_contact = excluded.emergency_contact,
            notes = excluded.notes
     returning ${PRIVATE_COLUMNS}`,
    [
      input.legalName,
      input.dateOfBirth,
      input.phone,
      input.postalAddress,
      input.emergencyContact,
      input.notes,
    ],
  );

  const row = result.rows[0];
  if (!row) throw new Error('Saving private personal data returned no row');
  return row;
}
