export type SubmissionUser = {
    id: number;
    name: string;
    displayName?: string | null;
};

export type SubmissionListProp = {
    id: number;
    user: SubmissionUser;
    day: number;
};
