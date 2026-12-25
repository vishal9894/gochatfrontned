import type { Metadata } from "next"
import "./globals.css"
import { AuthInit } from "@/components/ui/AuthInit"

export const metadata: Metadata = {
	title: "ChatApp - Real-time Chat",
	description: "Real-time chat application built with Go, MongoDB, and Next.js",
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
	return (
		<html lang="en">
			<body>
				<AuthInit />
				{children}
			</body>
		</html>
	)
}
