import { randomBytes } from 'node:crypto';
import { type Account, type Accounts, digestOf, Refused } from './auth';
import { type Db, transaction } from './db';
import type { Spaces } from './spaces';

// A person's own code for another of their devices (design/join-once.md): made on a device that is
// signed in, shown there as a QR code and a link, it signs the other in without the password. It
// works once, for ten minutes, and only while the device that made it is signed in, so a new
// password or a sign-out ends it too. Only its digest is kept.

const WORKS_MS = 10 * 60 * 1000;
/** One used or run out is kept for a day, for a late device to be told why it does not work. */
const KEPT_MS = 24 * 60 * 60 * 1000;

interface Row {
  code_hash: string;
  account_id: string;
  expires_at: number;
  used_at: number | null;
  used_by: string | null;
}

/** Whom a code signs in, for the other device to ask before it does; `personal` when Personal is kept here too. */
export interface DeviceCodeInfo {
  name: string;
  email: string;
  spaces: string[];
  personal: boolean;
}

export class DeviceCodes {
  constructor(
    private readonly db: Db,
    private readonly accounts: Accounts,
    private readonly spaces: Spaces,
    private readonly now: () => number = Date.now,
  ) {}

  /** A new code, and for how many seconds it works: the device counts them by its own clock. */
  make(account: string, device: string): { code: string; seconds: number } {
    const now = this.now();
    this.db.prepare('DELETE FROM device_codes WHERE expires_at < ?').run(now - KEPT_MS);
    const code = randomBytes(18).toString('base64url');
    this.db.prepare('INSERT INTO device_codes (code_hash, account_id, device_id, expires_at) VALUES (?, ?, ?, ?)').run(digestOf(code), account, device, now + WORKS_MS);
    return { code, seconds: WORKS_MS / 1000 };
  }

  /** The device a code of this account signed in, for the one showing it to say; null while it waits. */
  usedBy(code: string, account: string): { device: string | null } {
    const row = this.db.prepare('SELECT used_at, used_by FROM device_codes WHERE code_hash = ? AND account_id = ?').get(digestOf(code), account) as Pick<Row, 'used_at' | 'used_by'> | undefined;
    if (!row) throw new Refused(404, 'no-code', 'No such code on this server');
    return { device: row.used_at === null ? null : (row.used_by ?? '') };
  }

  look(code: string): DeviceCodeInfo {
    const { name, email, id } = this.accounts.get(this.row(code).account_id);
    const spaces = this.spaces.of(id);
    return { name, email, spaces: spaces.filter((space) => !space.personal).map((space) => space.name), personal: spaces.some((space) => space.personal) };
  }

  signIn(code: string, device: unknown): { token: string; account: Account } {
    return transaction(this.db, () => {
      const row = this.row(code);
      const { id, email, name, role } = this.accounts.get(row.account_id);
      const token = this.accounts.newDevice(id, device);
      this.db.prepare('UPDATE device_codes SET used_at = ?, used_by = (SELECT name FROM devices WHERE token_hash = ?) WHERE code_hash = ?').run(this.now(), digestOf(token), row.code_hash);
      return { token, account: { id, email, name, role } };
    });
  }

  private row(code: string): Row {
    const row = this.db
      .prepare('SELECT c.*, d.revoked_at FROM device_codes c JOIN devices d ON d.id = c.device_id WHERE c.code_hash = ?')
      .get(digestOf(code)) as (Row & { revoked_at: number | null }) | undefined;
    if (!row) throw new Refused(404, 'no-code', 'This code leads nowhere on this server');
    if (row.used_at !== null) throw new Refused(410, 'code-used', 'This code was used already');
    if (row.expires_at < this.now() || row.revoked_at !== null) throw new Refused(410, 'code-expired', 'This code ran out');
    return row;
  }
}
