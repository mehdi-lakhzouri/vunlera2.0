import {
  createHash,
  generateKeyPairSync,
  type KeyObject,
  randomBytes,
  sign,
} from 'node:crypto';
import { ORIGIN } from './test-env';

type Cbor = number | string | Buffer | Map<number | string, Cbor>;

const FLAG = { userPresent: 0x01, userVerified: 0x04, attested: 0x40 };

const sha256 = (data: Buffer | string): Buffer =>
  createHash('sha256').update(data).digest();

const uint16 = (value: number): Buffer =>
  Buffer.from([value >> 8, value & 0xff]);

/** The subset of CBOR that an attestation needs. */
function cbor(value: Cbor): Buffer {
  const head = (major: number, length: number): Buffer =>
    length < 24
      ? Buffer.from([(major << 5) | length])
      : length < 256
        ? Buffer.from([(major << 5) | 24, length])
        : Buffer.concat([Buffer.from([(major << 5) | 25]), uint16(length)]);
  if (typeof value === 'number') {
    return value >= 0 ? head(0, value) : head(1, -1 - value);
  }
  if (typeof value === 'string') {
    return Buffer.concat([
      head(3, Buffer.byteLength(value)),
      Buffer.from(value),
    ]);
  }
  if (Buffer.isBuffer(value)) {
    return Buffer.concat([head(2, value.length), value]);
  }
  return Buffer.concat([
    head(5, value.size),
    ...[...value].flatMap(([key, item]) => [cbor(key), cbor(item)]),
  ]);
}

/** A passkey in software: real keys and signatures, no browser. */
export class SoftAuthenticator {
  private readonly id = randomBytes(32);
  private readonly privateKey: KeyObject;
  private readonly coseKey: Buffer;
  counter = 0;
  /** False: the device was touched, but no PIN or biometrics were checked. */
  verifiesUser = true;

  constructor() {
    const pair = generateKeyPairSync('ec', { namedCurve: 'P-256' });
    this.privateKey = pair.privateKey;
    const { x, y } = pair.publicKey.export({ format: 'jwk' });
    this.coseKey = cbor(
      new Map<number, Cbor>([
        [1, 2],
        [3, -7],
        [-1, 1],
        [-2, Buffer.from(x!, 'base64url')],
        [-3, Buffer.from(y!, 'base64url')],
      ]),
    );
  }

  register({ challenge, rp }: { challenge: string; rp: { id: string } }) {
    const authData = Buffer.concat([
      this.authenticatorData(rp.id, FLAG.attested),
      Buffer.alloc(16),
      uint16(this.id.length),
      this.id,
      this.coseKey,
    ]);
    return this.credential({
      clientDataJSON: this.clientData('webauthn.create', challenge),
      attestationObject: cbor(
        new Map<string, Cbor>([
          ['fmt', 'none'],
          ['attStmt', new Map()],
          ['authData', authData],
        ]),
      ),
    });
  }

  authenticate({ challenge, rpId }: { challenge: string; rpId: string }) {
    this.counter += 1;
    const clientDataJSON = this.clientData('webauthn.get', challenge);
    const authenticatorData = this.authenticatorData(rpId);
    const signed = Buffer.concat([authenticatorData, sha256(clientDataJSON)]);
    return this.credential({
      clientDataJSON,
      authenticatorData,
      signature: sign('sha256', signed, this.privateKey),
    });
  }

  private credential(response: Record<string, Buffer>) {
    const id = this.id.toString('base64url');
    return {
      id,
      rawId: id,
      type: 'public-key',
      clientExtensionResults: {},
      response: Object.fromEntries(
        Object.entries(response).map(([key, value]) => [
          key,
          value.toString('base64url'),
        ]),
      ),
    };
  }

  private clientData(type: string, challenge: string): Buffer {
    return Buffer.from(
      JSON.stringify({ type, challenge, origin: ORIGIN, crossOrigin: false }),
    );
  }

  private authenticatorData(rpId: string, extraFlags = 0): Buffer {
    const counter = Buffer.alloc(4);
    counter.writeUInt32BE(this.counter);
    const flags =
      FLAG.userPresent |
      (this.verifiesUser ? FLAG.userVerified : 0) |
      extraFlags;
    return Buffer.concat([sha256(rpId), Buffer.from([flags]), counter]);
  }
}
