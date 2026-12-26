"use client"

import { useEffect, useRef } from "react"
import { useAuthStore } from "@/store/useAuthStore"
import { api } from "@/lib/api"

export function AuthInit() {
	const done = useRef(false)

	useEffect(() => {
		if (done.current) return
		done.current = true
	const token = typeof window !== "undefined" ? localStorage.getItem("token") : null
	if (!token) {
		useAuthStore.getState().setHydrated(true)
		return
	}
	useAuthStore.setState({ token })
	useAuthStore.getState().setHydrated(true)
	api.me()
		.then(async (u) => {
			useAuthStore.setState({ user: u })
			const { ensureUserKeys } = await import("@/lib/crypto")
			const { publicKey, encryptedPrivateKey } = await ensureUserKeys(u, api.updatePublicKey)
			useAuthStore.setState({
				user: {
					...u,
					...(publicKey ? { public_key: publicKey } : {}),
					...(encryptedPrivateKey ? { encrypted_private_key: encryptedPrivateKey } : {}),
				},
			})
		})
			.catch(() => {
				localStorage.removeItem("token")
				useAuthStore.setState({ user: null, token: null })
				if (typeof window !== "undefined") window.location.replace("/login")
			})
	}, [])

	return null
}
