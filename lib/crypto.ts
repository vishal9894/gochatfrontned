import * as openpgp from "openpgp"

const PRIVATE_KEY_STORAGE = "pgp_private_key"
const PUBLIC_KEY_STORAGE = "pgp_public_key"
const KEY_OWNER_STORAGE = "pgp_key_owner"

export const UNDECRYPTABLE_FALLBACK = "🔒 Encrypted message (cannot decrypt with your key)"

function privateKeyKey(userId?: string) {
  return userId ? `${PRIVATE_KEY_STORAGE}_${userId}` : PRIVATE_KEY_STORAGE
}

function publicKeyKey(userId?: string) {
  return userId ? `${PUBLIC_KEY_STORAGE}_${userId}` : PUBLIC_KEY_STORAGE
}

export async function generateKeys(username: string) {
  const { privateKey, publicKey } = await openpgp.generateKey({
    type: "ecc",
    curve: "ed25519Legacy",
    userIDs: [{ name: username }],
  })
  return { privateKey, publicKey }
}

export async function storeKeys(privateKey: string, publicKey: string, userId?: string) {
  if (typeof window === "undefined") return
  localStorage.setItem(privateKeyKey(userId), privateKey)
  localStorage.setItem(publicKeyKey(userId), publicKey)
  if (userId) {
    localStorage.setItem(KEY_OWNER_STORAGE, userId)
  }
}

export function getStoredPrivateKey(userId?: string): string | null {
  if (typeof window === "undefined") return null
  return localStorage.getItem(privateKeyKey(userId))
}

export function getStoredPublicKey(userId?: string): string | null {
  if (typeof window === "undefined") return null
  return localStorage.getItem(publicKeyKey(userId))
}

export function isEncryptedMessage(text: string | undefined | null): boolean {
  return typeof text === "string" && text.includes("BEGIN PGP MESSAGE")
}

export async function encryptPrivateKeyBackup(privateKey: string, password: string): Promise<string> {
  const encrypted = await openpgp.encrypt({
    message: await openpgp.createMessage({ text: privateKey }),
    passwords: [password],
  })
  return encrypted as string
}

export async function decryptPrivateKeyBackup(
  backupArmored: string,
  password: string
): Promise<{ privateKey: string; publicKey: string }> {
  const message = await openpgp.readMessage({ armoredMessage: backupArmored })
  const { data } = await openpgp.decrypt({
    message,
    passwords: [password],
  })
  const privateKey = data as string
  const parsedPriv = await openpgp.readPrivateKey({ armoredKey: privateKey })
  const publicKey = parsedPriv.toPublic().armor()
  return { privateKey, publicKey }
}

type KeyUser = {
  id: string
  username: string
  public_key?: string
  encrypted_private_key?: string
}

type SyncKeyFn = (publicKey: string, encryptedPrivateKey?: string) => Promise<unknown>

const inFlightKeyEnsures = new Map<
  string,
  Promise<{ privateKey: string | null; publicKey: string | null; encryptedPrivateKey?: string }>
>()

function tryMigrateLegacyKeys(user: KeyUser): { privateKey: string; publicKey: string } | null {
  const legacyPriv = localStorage.getItem(PRIVATE_KEY_STORAGE)
  const legacyPub = localStorage.getItem(PUBLIC_KEY_STORAGE)
  const owner = localStorage.getItem(KEY_OWNER_STORAGE)
  const canMigrate =
    legacyPriv &&
    legacyPub &&
    (!owner || owner === user.id) &&
    (!user.public_key || user.public_key === legacyPub)

  if (!canMigrate) return null
  return { privateKey: legacyPriv, publicKey: legacyPub }
}

export function ensureUserKeys(
  user: KeyUser,
  syncPublicKey: SyncKeyFn,
  password?: string
): Promise<{ privateKey: string | null; publicKey: string | null; encryptedPrivateKey?: string }> {
  const cacheKey = `${user.id}:${password ? "with-pw" : "no-pw"}`
  const existing = inFlightKeyEnsures.get(cacheKey)
  if (existing) return existing

  const promise = (async () => {
    if (typeof window === "undefined") {
      throw new Error("Cannot manage PGP keys on the server")
    }

    // 1. If password is available and server already has an encrypted backup, restore it
    if (password && user.encrypted_private_key) {
      try {
        const restored = await decryptPrivateKeyBackup(user.encrypted_private_key, password)
        await storeKeys(restored.privateKey, restored.publicKey, user.id)
        if (user.public_key !== restored.publicKey) {
          try {
            await syncPublicKey(restored.publicKey)
          } catch (err) {
            console.error("Failed to sync restored public key", err)
          }
        }
        return {
          privateKey: restored.privateKey,
          publicKey: restored.publicKey,
          encryptedPrivateKey: user.encrypted_private_key,
        }
      } catch (err) {
        console.warn("Could not decrypt existing private key backup with password:", err)
      }
    }

    let privateKey = getStoredPrivateKey(user.id)
    let publicKey = getStoredPublicKey(user.id)

    // 2. Migrate legacy unscoped keypair only if it belongs to this user
    if (!privateKey || !publicKey) {
      const migrated = tryMigrateLegacyKeys(user)
      if (migrated) {
        privateKey = migrated.privateKey
        publicKey = migrated.publicKey
        await storeKeys(privateKey, publicKey, user.id)
      }
    }

    // 3. If still no local keypair:
    //    - If server already has an encrypted backup (and we have no password yet), wait for user password restore
    //      instead of generating a conflicting keypair that breaks other devices.
    //    - Otherwise generate a new keypair.
    if (!privateKey || !publicKey) {
      if (user.encrypted_private_key && !password) {
        return {
          privateKey: null,
          publicKey: user.public_key || null,
          encryptedPrivateKey: user.encrypted_private_key,
        }
      }
      const generated = await generateKeys(user.username)
      privateKey = generated.privateKey
      publicKey = generated.publicKey
      await storeKeys(privateKey, publicKey, user.id)
    }

    // 4. If we have the password and no valid backup on server yet, upload encrypted backup + public key
    if (password) {
      const backup = await encryptPrivateKeyBackup(privateKey, password)
      try {
        await syncPublicKey(publicKey, backup)
      } catch (err) {
        console.error("Failed to upload encrypted key backup", err)
      }
      return { privateKey, publicKey, encryptedPrivateKey: backup }
    }

    // 5. Without password: only upload publicKey if server has no encrypted backup from another device
    if (!user.encrypted_private_key && user.public_key !== publicKey) {
      try {
        await syncPublicKey(publicKey)
      } catch (err) {
        console.error("Failed to upload public key", err)
      }
    }

    return {
      privateKey,
      publicKey,
      encryptedPrivateKey: user.encrypted_private_key,
    }
  })().finally(() => {
    inFlightKeyEnsures.delete(cacheKey)
  })

  inFlightKeyEnsures.set(cacheKey, promise)
  return promise
}

export async function encryptMessage(plaintext: string, recipientPublicKeys: string | string[]): Promise<string> {
  const keys = Array.from(new Set(Array.isArray(recipientPublicKeys) ? recipientPublicKeys : [recipientPublicKeys])).filter(Boolean)
  const pubKeys = await Promise.all(keys.map((k) => openpgp.readKey({ armoredKey: k })))
  const encrypted = await openpgp.encrypt({
    message: await openpgp.createMessage({ text: plaintext }),
    encryptionKeys: pubKeys,
  })
  return encrypted as string
}

export async function decryptMessage(ciphertext: string, privateKeyArmored: string): Promise<string> {
  const privKey = await openpgp.readPrivateKey({ armoredKey: privateKeyArmored })
  const message = await openpgp.readMessage({ armoredMessage: ciphertext })
  const { data } = await openpgp.decrypt({
    message,
    decryptionKeys: privKey,
  })
  return data as string
}

export async function decryptIfNeeded(text: string, privateKeyArmored: string | null): Promise<string> {
  if (!isEncryptedMessage(text)) return text
  if (!privateKeyArmored) return UNDECRYPTABLE_FALLBACK
  try {
    return await decryptMessage(text, privateKeyArmored)
  } catch (err) {
    console.warn("decryptIfNeeded failed:", err)
    return UNDECRYPTABLE_FALLBACK
  }
}
