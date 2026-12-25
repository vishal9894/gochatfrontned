export type NotificationPayload = {
	roomId: string
	roomName: string
	senderName: string
	content: string
	messageId: string
}

let permissionRequested = false
let permissionGranted = false

export function requestNotificationPermission(): Promise<boolean> {
	if (typeof window === "undefined" || !("Notification" in window)) {
		return Promise.resolve(false)
	}

	if (Notification.permission === "granted") {
		permissionGranted = true
		return Promise.resolve(true)
	}

	if (Notification.permission === "denied") {
		return Promise.resolve(false)
	}

	if (permissionRequested) {
		return Promise.resolve(permissionGranted)
	}

	permissionRequested = true

	return Notification.requestPermission().then((result) => {
		permissionGranted = result === "granted"
		return permissionGranted
	})
}

export function showNotification(payload: NotificationPayload) {
	if (typeof window === "undefined" || !("Notification" in window)) return
	if (Notification.permission !== "granted") return

	const options: NotificationOptions = {
		body: payload.content,
		icon: "/favicon.ico",
		badge: "/favicon.ico",
		tag: `chat-${payload.roomId}`,
		requireInteraction: false,
		data: {
			roomId: payload.roomId,
			messageId: payload.messageId,
		},
	} as NotificationOptions

	const notification = new Notification(`${payload.senderName} (${payload.roomName})`, options)

	notification.onclick = () => {
		window.focus()
		if (document.visibilityState !== "visible") {
			// app will route to the room when focused via data
		}
		notification.close()
	}
}
