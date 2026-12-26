import { ImageResponse } from "next/og"

export const size = {
	width: 180,
	height: 180,
}

export const contentType = "image/png"

export default function AppleIcon() {
	return new ImageResponse(
		(
			<div
				style={{
					width: "100%",
					height: "100%",
					display: "flex",
					alignItems: "center",
					justifyContent: "center",
					background: "linear-gradient(135deg, #2563eb 0%, #4f46e5 100%)",
					borderRadius: 42,
				}}
			>
				<svg width="108" height="108" viewBox="0 0 24 24" fill="none">
					<path
						d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"
						fill="#ffffff"
					/>
					<circle cx="9.5" cy="12" r="1.15" fill="#2563eb" />
					<circle cx="12.5" cy="12" r="1.15" fill="#2563eb" />
					<circle cx="15.5" cy="12" r="1.15" fill="#2563eb" />
				</svg>
			</div>
		),
		{ ...size }
	)
}
