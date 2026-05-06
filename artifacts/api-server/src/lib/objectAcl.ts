// Legacy file — ACL logic has been replaced by S3/R2 bucket policies.
// Kept as a stub to avoid breaking imports if referenced elsewhere.

export enum ObjectPermission {
  READ = "read",
  WRITE = "write",
}

export interface ObjectAclPolicy {
  owner: string;
  visibility: "public" | "private";
}
