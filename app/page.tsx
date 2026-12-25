"use client"

import { useEffect } from "react"
import { useRouter } from "next/navigation"
import { useAuthStore } from "@/store/useAuthStore"

export default function HomePage() {
	const router = useRouter()
	const token = useAuthStore((s) => s.token)

	useEffect(() => {
		if (!token) {
			router.replace("/login")
		} else {
			router.replace("/chat")
		}
	}, [token, router])
	

	return (
		<div className="flex h-screen items-center justify-center">
			<div className="text-sm text-muted-foreground">Loading...</div>
		</div>
	)
}
