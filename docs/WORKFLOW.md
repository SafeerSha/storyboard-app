# REQly — End-to-End Workflow & Realtime Architecture

## 1. Complete Workspace, Execution & Bug Flow

```mermaid
flowchart TD
    subgraph Setup["1. Organization & Project Setup"]
        O1["Owner creates Organization"] --> O2["Add active members by @reqlyId or email"]
        O2 --> O3["Create or link Project to Organization"]
        O3 --> O4["Project Team popover: select org members"]
        O4 --> O5["Owner auto-included; selected members see project"]
        O2 -. "Member removed" .-> O6["Clean project, story & task assignments (keep audit logs)"]
    end

    subgraph Planning["2. Modules & Stories"]
        O5 --> M1["Create Module (status auto-derived from stories)"]
        M1 --> S1["Create Story: Manual or AI Generate"]
        S1 --> S2["Type: Feature / Bug / Test + unique #XXXXXX code"]
        S2 --> S3["Assign 1 member (single-select; project owner or creator)"]
        S3 --> MS["Module status updates automatically: Backlog -> To Do -> In Progress -> Done"]
    end

    subgraph Execution["3. Tasks Under Story"]
        S3 --> T1["Add Task (auto-assigned if created by story assignee; Unassigned if by creator/owner)"]
        T1 --> T2["Unique #XXXXXX code; Assign To & Status hidden on create (shown on edit)"]
        T2 --> T3{"Task has assignee?"}
        T3 -- "No" --> T4["Start Timer & Raise Bug disabled until assigned"]
        T3 -- "Yes" --> T5["Start / Stop live Timer"]
        T5 --> T6["Mark Task Done (circle toggle)"]
        T2 -. "Creator or Owner" .-> T7["Inline Delete popover confirmation"]
    end

    subgraph Bugs["4. Bugs Raised Against Task"]
        T5 --> B1["Click Raise Bug (Bug+ icon)"]
        B1 --> B2["Manual: Severity + Steps (opt) + Expected (opt) + Actual (*)\nor AI Generate with Type selector"]
        B2 --> B3["Saves TaskCode #XXXXXX ref in raw_requirement"]
        B3 --> B4["Hidden from main list; nested in parent story Bugs (N) collapsible"]
        B4 --> B5["Single-select Assign (creator or owner), Status, Delete popover, Mark Done"]
        B5 --> B6["Bug popup links back to #XXXXXX Task Detail Drawer"]
    end

    subgraph Completion["5. Story & Module Sign-off"]
        T6 --> S4["Assignee moves Story to Review / Done"]
        B5 --> S4
        S4 --> MS
    end

    O6 -. "Hides stale assignees on read" .-> S3
```

---

## 2. Realtime Socket.IO & In-App Notification Flow

```mermaid
sequenceDiagram
    participant Owner as Project Owner
    participant API as NestJS Backend
    participant DB as PostgreSQL (Prisma)
    participant WS as Socket.IO Gateway
    participant Member as Assigned Member

    Owner->>API: Assign member to Story / Bug / Task / Project / Org
    API->>DB: Enforce auth + org membership + save record
    API->>DB: Save notification (link_url, is_read = false)
    API->>WS: Emit notification:new to user:memberId
    WS-->>Member: Instant toast + bell badge + click-to-open link
    API->>WS: Emit story:assigned / story:created / story:updated / project:members_updated
    WS-->>Owner: Live UI sync in project room
    WS-->>Member: Live UI sync in project room (no refresh)

    Member->>API: Raise Bug / Mark Task, Bug, or Story Review or Done
    API->>DB: Save change + create owner notification
    API->>WS: Emit notification:new to user:ownerId
    WS-->>Owner: Instant toast + bell badge
```

---

## 3. Permissions & Notification Matrix

### Action Permissions

| Action | Project Owner / Super Admin | Story / Bug / Task Creator | Assigned Member | Client Viewer |
| --- | :---: | :---: | :---: | :---: |
| Add/remove org & project members | Yes | No | No | No |
| Assign/unassign Story or Bug | Yes | Yes (own, active access) | No | No |
| Delete Task | Yes | Yes (own, active access) | Only if creator | No |
| Start Timer / Raise Bug on Task | When task has assignee | When task has assignee | When task has assignee | Hidden |

### Instant In-App Notifications

| Event | Recipient |
| --- | --- |
| Added to organization | Added member |
| Added to project | Added member |
| Story assigned | Assigned member |
| Bug raised | Project owner |
| Bug assigned | Assigned member |
| Task assigned / reassigned | Assigned member |
| Task marked `Done` | Project owner |
| Story / Bug moved to `Review` or `Done` | Project owner |

*(Self-actions never trigger notifications to the actor.)*

---

## 4. Tracking IDs & Data Notes

- **6-digit tracking codes (`#XXXXXX`):** Generated using `crypto.randomInt(100000, 1000000)` with unique indexes on `stories.tracking_code` and `tasks.tracking_code`. Click-to-copy is available in both Story/Bug and Task detail popup headers.
- **Bug → Task linking:** Stored in `raw_requirement` with `TaskCode: #XXXXXX`, task UUID, parent story title, and `/project/<projectId>?taskId=<taskId>` deep-link. Task-linked bugs stay nested under their parent story's collapsible **Bugs** section rather than appearing in the main module story list.
- **Organization member removal:** Cleans up active `project_members`, `story_reviewers`, and `tasks.assignees` entries inside that organization's projects while preserving audit logs and historical records.
- **Realtime security:** Socket.IO handshakes authenticate via existing `HttpOnly` session cookies, auto-join `user:<actor.id>`, and verify `ProjectAccessService.assertProjectAccess()` before allowing `project:join`.
