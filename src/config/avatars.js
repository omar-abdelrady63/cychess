export const GENDERS = [
    { id: 'male', label: 'Male' },
    { id: 'female', label: 'Female' }
];

export const AVATARS_BY_GENDER = {
    male: [
        { id: 'male-1', label: 'Male avatar 1', url: '/assets/avatars/male-1.svg' },
        { id: 'male-2', label: 'Male avatar 2', url: '/assets/avatars/male-2.svg' },
        { id: 'male-3', label: 'Male avatar 3', url: '/assets/avatars/male-3.svg' },
        { id: 'male-4', label: 'Male avatar 4', url: '/assets/avatars/male-4.svg' },
        { id: 'male-5', label: 'Male avatar 5', url: '/assets/avatars/male-5.svg' },
        { id: 'male-6', label: 'Male avatar 6', url: '/assets/avatars/male-6.svg' }
    ],
    female: [
        { id: 'female-1', label: 'Female avatar 1', url: '/assets/avatars/female-1.svg' },
        { id: 'female-2', label: 'Female avatar 2', url: '/assets/avatars/female-2.svg' },
        { id: 'female-3', label: 'Female avatar 3', url: '/assets/avatars/female-3.svg' },
        { id: 'female-4', label: 'Female avatar 4', url: '/assets/avatars/female-4.svg' },
        { id: 'female-5', label: 'Female avatar 5', url: '/assets/avatars/female-5.svg' },
        { id: 'female-6', label: 'Female avatar 6', url: '/assets/avatars/female-6.svg' }
    ]
};

export const getDefaultAvatar = (gender) => AVATARS_BY_GENDER[gender]?.[0]?.url || '';

export const isAvatarForGender = (avatarUrl, gender) =>
    Boolean(gender && AVATARS_BY_GENDER[gender]?.some((a) => a.url === avatarUrl));
