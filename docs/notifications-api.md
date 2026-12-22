# Notification inbox

Send `Authorization: Bearer <access-token>` on every request. The API derives the user from the token. Neither PATCH needs a request body.

| Method | Path | Success (HTTP 200) |
| --- | --- | --- |
| GET | `/api/me/notifications` | `{ "success": true, "data": [...] }` |
| PATCH | `/api/me/notifications/:notificationId/read` | `{ "success": true, "data": true }` |
| PATCH | `/api/me/notifications/read-all` | `{ "success": true, "data": true }` |

## Example GET response

```json
{
  "success": true,
  "data": [
    {
      "id": 42,
      "type": "invitation.received",
      "data": {
        "invitationId": 8,
        "eventId": 24,
        "eventName": "Tech Fest",
        "senderOrganizationId": 4,
        "senderOrganizationName": "Computer Society",
        "recipientOrganizationId": 10,
        "intendedRole": "co_host"
      },
      "createdAt": "2026-12-22 09:30:00+00",
      "readAt": null
    },
    {
      "id": 41,
      "type": "invitation.responded",
      "data": {
        "invitationId": 7,
        "eventId": 25,
        "eventName": "Open Day",
        "senderOrganizationId": 10,
        "recipientOrganizationId": 12,
        "recipientOrganizationName": "Robotics Club",
        "response": "accepted"
      },
      "createdAt": "2026-12-21 09:30:00+00",
      "readAt": "2026-12-21 10:00:00+00"
    }
  ]
}
```

## TypeScript response types

Use `NotificationsResponse` for GET and `MarkReadResponse` for both PATCH endpoints.
The outer `data` contains the result. Each `InboxItem.data` contains the payload for its `type`.

```ts
export type ErrorCode =
  | "BAD_REQUEST"
  | "VALIDATION_ERROR"
  | "INVALID_CREDENTIALS"
  | "NOT_FOUND"
  | "UNAUTHORIZED"
  | "ALREADY_EXISTS"
  | "INTERNAL_SERVER_ERROR"
  | "FORBIDDEN"
  | "CONFLICT";

export type ApiResponse<T> =
  | {
      success: true;
      data: T;
    }
  | {
      success: false;
      code: ErrorCode;
      message: string;
      errors: {
        path: (string | number)[];
        message: string;
        code: string;
      }[];
    };

export type NotificationsResponse = ApiResponse<InboxItem[]>;
export type MarkReadResponse = ApiResponse<true>;

// Only invitations are active. Workflow submission is email-only.
export type InboxItem = {
	id: number;
	createdAt: string;
	readAt: string | null;
} & (
	| {
			type: "invitation.received";
			data: {
				invitationId: number;
				eventId: number;
				eventName: string;
				senderOrganizationId: number;
				senderOrganizationName: string;
				recipientOrganizationId: number;
				intendedRole: "co_host";
			};
	  }
	| {
			type: "invitation.responded";
			data: {
				invitationId: number;
				eventId: number;
				eventName: string;
				senderOrganizationId: number;
				recipientOrganizationId: number;
				recipientOrganizationName: string;
				response: "accepted" | "rejected";
			};
	  }
	| {
			type: "workflow.approval_assigned";
			data: {
				eventId: number;
				eventName: string;
				workflowInstanceId: number;
				stepId: number;
				stepName: string;
			};
	  }
	| {
			type: "workflow.step_completed";
			data: {
				eventId: number;
				eventName: string;
				workflowInstanceId: number;
				stepId: number;
				stepName: string;
				nextStepName?: string | null | undefined;
			};
	  }
	| {
			type: "workflow.rejected";
			data: {
				eventId: number;
				eventName: string;
				workflowInstanceId: number;
				stepId: number;
				stepName: string;
				remarks: string | null;
			};
	  }
	| {
			type: "workflow.approved";
			data: {
				eventId: number;
				eventName: string;
				workflowInstanceId: number;
			};
	  }
);

export type NotificationType = InboxItem["type"];
```
