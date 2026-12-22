export function getWorkflowSubmittedContent(
	eventTitle: string,
	firstStepName: string | null,
	startsAt: string,
	endsAt: string,
) {
	return `
<p>Hello,</p>
<p>Your event <strong>${eventTitle}</strong> has been submitted for approval. The approval workflow has started.</p>
${firstStepName == null ? "" : `<p>Stage <strong>${firstStepName}</strong> is now active and pending review.</p>`}
<p>Event: ${eventTitle}</p>
<p>Starts: ${startsAt.slice(0, 10)}</p>
<p>Ends: ${endsAt.slice(0, 10)}</p>
<p>This is an automated message. Please do not reply.</p>
`;
}

export function getStepActivatedContent(
	eventTitle: string,
	stepName: string,
	roleName: string | undefined,
	scopeName: string | null | undefined,
	dashboardUrl: string,
) {
	return `
<p>Hello,</p>
<p>You are required to review an event approval request.</p>
<p>Event: <strong>${eventTitle}</strong></p>
<p>Stage: ${stepName}</p>
${roleName && scopeName ? `<p>Your role: ${roleName} at ${scopeName}</p>` : ""}
<p>Please log in to the portal to view the details and submit your decision:</p>
<p>${dashboardUrl}</p>
<p>This is an automated message. Please do not reply.</p>
`;
}

export function getWorkflowApprovedContent(eventTitle: string) {
	return `
<p>Hello,</p>
<p>Your event <strong>${eventTitle}</strong> has been approved through all workflow stages.</p>
<p>This is an automated message. Please do not reply.</p>
`;
}

export function getWorkflowDeniedContent(
	eventTitle: string,
	stepName: string,
	remarks: string | null,
) {
	return `
<p>Hello,</p>
<p>The approval for event <strong>${eventTitle}</strong> was rejected at stage <strong>${stepName}</strong>.</p>
<p>Remarks: ${remarks ?? "No remarks provided."}</p>
<p>You may update the event details and resubmit for approval.</p>
<p>This is an automated message. Please do not reply.</p>
`;
}
