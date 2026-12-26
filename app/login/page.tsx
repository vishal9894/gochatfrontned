"use client"

import { useState, useEffect } from "react"
import { useRouter } from "next/navigation"
import Link from "next/link"
import { useAuthStore } from "@/store/useAuthStore"
import { api } from "@/lib/api"

export default function LoginPage() {
	const router = useRouter()
	const token = useAuthStore((s) => s.token)
	const hydrated = useAuthStore((s) => s.hydrated)

	useEffect(() => {
		if (hydrated && token) router.replace("/chat")
	}, [hydrated, token, router])
	const setToken = useAuthStore((s) => s.setToken)
	const setUser = useAuthStore((s) => s.setUser)

	const [email, setEmail] = useState("")
	const [password, setPassword] = useState("")
	const [error, setError] = useState("")
	const [loading, setLoading] = useState(false)

	async function handleSubmit(e: React.FormEvent) {
		e.preventDefault()
		setError("")
		setLoading(true)
		try {
			const res = await api.login({ email, password })
			setToken(res.token)
			localStorage.setItem("token", res.token)
			const { ensureUserKeys } = await import("@/lib/crypto")
			const { publicKey, encryptedPrivateKey } = await ensureUserKeys(
				res.user,
				api.updatePublicKey,
				password
			)
			setUser({
				...res.user,
				...(publicKey ? { public_key: publicKey } : {}),
				...(encryptedPrivateKey ? { encrypted_private_key: encryptedPrivateKey } : {}),
			})
			router.replace("/chat")
		} catch (err: any) {
			setError(err.message || "Login failed")
		} finally {
			setLoading(false)
		}
	}

	return (
		<div className="flex min-h-screen items-center justify-center p-4">
			<div className="w-full max-w-sm rounded-xl border border-border bg-card p-6 shadow-xl">
				<div className="mb-6 text-center">
					<div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-primary text-primary-foreground">
						<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
							<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
						</svg>
					</div>
					<h1 className="text-xl font-bold">Welcome back</h1>
					<p className="text-sm text-muted-foreground">Sign in to your account</p>
				</div>

				<form onSubmit={handleSubmit} className="space-y-4">
					<div>
						<label className="mb-1 block text-sm font-medium" htmlFor="email">Email</label>
						<input
							id="email"
							type="email"
							required
							value={email}
							onChange={(e) => setEmail(e.target.value)}
							className="w-full rounded-lg border border-border bg-muted px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-primary"
							placeholder="you@example.com"
						/>
					</div>
					<div>
						<label className="mb-1 block text-sm font-medium" htmlFor="password">Password</label>
						<input
							id="password"
							type="password"
							required
							value={password}
							onChange={(e) => setPassword(e.target.value)}
							className="w-full rounded-lg border border-border bg-muted px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-primary"
							placeholder="••••••"
						/>
					</div>

					{error && <p className="text-sm text-red-400">{error}</p>}

					<button
						type="submit"
						disabled={loading}
						className="w-full rounded-lg bg-primary py-2 text-sm font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-50"
					>
						{loading ? "Signing in..." : "Sign in"}
					</button>
				</form>

				<p className="mt-4 text-center text-sm text-muted-foreground">
					Don&apos;t have an account?{" "}
					<Link href="/register" className="font-medium text-primary hover:underline">
						Register
					</Link>
				</p>
			</div>
		</div>
	)
}
