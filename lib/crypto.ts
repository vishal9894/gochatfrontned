import * as openpgp from "openpgp"

const PRIVATE_KEY_STORAGE = "pgp_private_key"
const PUBLIC_KEY_STORAGE = "pgp_public_key"

export async function generateKeys(username: string, password: string) {
  const { privateKey, publicKey } = await openpgp.generateKey({
    type: "ecc",
    curve: "ed25519Legacy",
    userIDs: [{ name: username }],
    passphrase: password,
  })
  return { privateKey, publicKey }
}

export async function storeKeys(privateKey: string, publicKey: string) {
  if (typeof window === "undefined") return
  localStorage.setItem(PRIVATE_KEY_STORAGE, privateKey)
  localStorage.setItem(PUBLIC_KEY_STORAGE, publicKey)
}

export function getStoredPrivateKey(): string | null {
  if (typeof window === "undefined") return null
  return localStorage.getItem(PRIVATE_KEY_STORAGE)
}

export function getStoredPublicKey(): string | null {
  if (typeof window === "undefined") return null
  return localStorage.getItem(PUBLIC_KEY_STORAGE)
}

export async function encryptMessage(plaintext: string, recipientPublicKey: string): Promise<string> {
  const pubKey = await openpgp.readKey({ armoredKey: recipientPublicKey })
  const encrypted = await openpgp.encrypt({
    message: await openpgp.createMessage({ text: plaintext }),
    encryptionKeys: pubKey,
  })
  return encrypted as string
}

export async function decryptMessage(ciphertext: string, privateKeyArmored: string, passphrase: string): Promise<string> {
  const privKey = await openpgp.readPrivateKey({ armoredKey: privateKeyArmored })
  const decryptedKey = await openpgp.decryptKey({ privateKey: privKey, passphrase })
  const message = await openpgp.readMessage({ armoredMessage: ciphertext })
  const { data } = await openpgp.decrypt({
    message,
    decryptionKeys: decryptedKey,
  })
  return data as string
}
