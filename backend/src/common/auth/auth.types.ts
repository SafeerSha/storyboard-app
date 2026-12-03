export type ActorType = 'freelancer' | 'super_admin' | 'client' | 'team_user';

export interface AuthActor {
  id: string;
  actorType: ActorType;
  role: string;
  name: string;
  email?: string | null;
  projectId?: string | null; // Set for client portal sessions
}
