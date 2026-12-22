function escapeHtml(value: string): string {
	return value
		.replaceAll("&", "&amp;")
		.replaceAll("<", "&lt;")
		.replaceAll(">", "&gt;")
		.replaceAll('"', "&quot;")
		.replaceAll("'", "&#39;");
}

export function getInvitationReceivedContent(
	data: NotificationPayloadMap["invitation.received"],
	invitationsUrl: string,
) {
	return `
<p>Hello,</p>
<p><strong>${escapeHtml(data.senderOrganizationName)}</strong> has invited your organization to join the event <strong>${escapeHtml(data.eventName)}</strong> as a <strong>${escapeHtml(data.intendedRole.replaceAll("_", " "))}</strong>.</p>
<p>Please log in to the portal to review and respond to this invitation:</p>
<p>${escapeHtml(invitationsUrl)}</p>
<p>This is an automated message. Please do not reply.</p>
`;
}

export function getInvitationRespondedContent(
	data: NotificationPayloadMap["invitation.responded"],
	eventUrl: string,
) {
	return `
<p>Hello,</p>
<p><strong>${escapeHtml(data.recipientOrganizationName)}</strong> has <strong>${escapeHtml(data.response)}</strong> your co-host invitation for the event <strong>${escapeHtml(data.eventName)}</strong>.</p>
<p>You can view the event details in the portal:</p>
<p>${escapeHtml(eventUrl)}</p>
<p>This is an automated message. Please do not reply.</p>
`;
}
