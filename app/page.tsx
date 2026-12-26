"use client"

import { useEffect } from "react"
import { useRouter } from "next/navigation"
import { useAuthStore } from "@/store/useAuthStore"

export default function HomePage() {
	const router = useRouter()
	const token = useAuthStore((s) => s.token)
	const hydrated = useAuthStore((s) => s.hydrated)

	useEffect(() => {
		if (!hydrated) return
		if (!token) {
			router.replace("/login")
		} else {
			router.replace("/chat")
		}
	}, [token, hydrated, router])
	

	return (
		<div className="flex h-screen items-center justify-center">
			<div className="text-sm text-muted-foreground">Loading...</div>
		</div>
	)
}
