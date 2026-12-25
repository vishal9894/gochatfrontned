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
		if (!token) return
		useAuthStore.setState({ token })
		api.me()
			.then((u) => {
				useAuthStore.setState({ user: u })
			})
			.catch(() => {
				// Don't wipe localStorage on me() failure; keep token for API calls
				useAuthStore.getState().setUser(null)
			})
	}, [])

	return null
}
