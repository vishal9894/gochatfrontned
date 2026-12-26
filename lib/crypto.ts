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

const inFlightKeyEnsures = new Map<string, Promise<{ privateKey: string; publicKey: string }>>()

export function ensureUserKeys(
  user: { id: string; username: string; public_key?: string },
  syncPublicKey: (publicKey: string) => Promise<unknown>
): Promise<{ privateKey: string; publicKey: string }> {
  const existing = inFlightKeyEnsures.get(user.id)
  if (existing) return existing

  const promise = (async () => {
    if (typeof window === "undefined") {
      throw new Error("Cannot manage PGP keys on the server")
    }

    let privateKey = getStoredPrivateKey(user.id)
    let publicKey = getStoredPublicKey(user.id)

    // Migrate legacy unscoped keypair only if it belongs to this user
    if (!privateKey || !publicKey) {
      const legacyPriv = localStorage.getItem(PRIVATE_KEY_STORAGE)
      const legacyPub = localStorage.getItem(PUBLIC_KEY_STORAGE)
      const owner = localStorage.getItem(KEY_OWNER_STORAGE)
      const canMigrate =
        legacyPriv &&
        legacyPub &&
        (!owner || owner === user.id) &&
        (!user.public_key || user.public_key === legacyPub)

      if (canMigrate) {
        privateKey = legacyPriv
        publicKey = legacyPub
        await storeKeys(privateKey, publicKey, user.id)
      }
    }

    if (!privateKey || !publicKey) {
      const generated = await generateKeys(user.username)
      privateKey = generated.privateKey
      publicKey = generated.publicKey
      await storeKeys(privateKey, publicKey, user.id)
    }

    if (user.public_key !== publicKey) {
      try {
        await syncPublicKey(publicKey)
      } catch (err) {
        console.error("Failed to upload public key", err)
      }
    }

    return { privateKey, publicKey }
  })().finally(() => {
    inFlightKeyEnsures.delete(user.id)
  })

  inFlightKeyEnsures.set(user.id, promise)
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
