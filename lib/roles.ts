import type { UserRole } from './types'

export const SIGNUP_ROLES: Exclude<UserRole, 'admin'>[] = [
  'citizen',
  'university',
  'industry',
  'ngo',
  'government',
]

export const ROLE_LABELS: Record<UserRole, string> = {
  citizen: 'Citizen',
  university: 'University / Research',
  industry: 'Industry / Startup',
  ngo: 'NGO / Civil Society',
  government: 'Government Official',
  admin: 'Platform Administrator',
}

export const ROLE_DESCRIPTIONS: Record<Exclude<UserRole, 'admin'>, string> = {
  citizen: 'Report challenges in your community and validate solutions.',
  university: 'Contribute research, students, and technical expertise.',
  industry: 'Bring engineering capacity, technology, and CSR funding.',
  ngo: 'Mobilise communities and drive on-ground implementation.',
  government: 'Coordinate departments, approve projects, and track outcomes.',
}

export const ROLE_HOME: Record<UserRole, string> = {
  citizen: '/dashboard',
  university: '/dashboard',
  industry: '/dashboard',
  ngo: '/dashboard',
  government: '/dashboard',
  admin: '/dashboard',
}

export const ORG_ROLES: UserRole[] = ['university', 'industry', 'ngo', 'government']

export function canCreateOrganization(role: UserRole) {
  return ORG_ROLES.includes(role) || role === 'admin'
}

export const JHARKHAND_DISTRICTS = [
  'Bokaro', 'Chatra', 'Deoghar', 'Dhanbad', 'Dumka', 'East Singhbhum', 'Garhwa',
  'Giridih', 'Godda', 'Gumla', 'Hazaribagh', 'Jamtara', 'Khunti', 'Koderma',
  'Latehar', 'Lohardaga', 'Pakur', 'Palamu', 'Ramgarh', 'Ranchi', 'Sahibganj',
  'Seraikela-Kharsawan', 'Simdega', 'West Singhbhum',
]
