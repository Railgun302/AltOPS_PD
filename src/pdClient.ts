import { api } from '@pagerduty/pdjs';
import dotenv from 'dotenv';
import fs from 'fs';

dotenv.config();

let API_KEY = process.env.PD_API_KEY || '';
const USER_EMAIL = process.env.PD_USER_EMAIL || '';

if (process.env.PD_API_KEY_FILE) {
  try {
    API_KEY = fs.readFileSync(process.env.PD_API_KEY_FILE, 'utf8').trim();
    console.log('Loaded PagerDuty API Key from Docker Secret');
  } catch (error: any) {
    console.error(`Failed to read API Key from secret file ${process.env.PD_API_KEY_FILE}:`, error.message);
  }
}

if (!API_KEY) {
  console.warn('WARNING: PD_API_KEY or PD_API_KEY_FILE is not properly configured.');
}

// Initialize the PagerDuty client
export const pd = api({ token: API_KEY });

// Generic client method wrapper
export const callPD = async (endpoint: string, method: 'GET' | 'POST' | 'PUT' | 'DELETE', data?: any) => {
  try {
    const headers: Record<string, string> = {};
    if (USER_EMAIL && (method === 'POST' || method === 'PUT' || method === 'DELETE')) {
      headers['From'] = USER_EMAIL;
    }

    const response = await pd({
      endpoint,
      method,
      data,
      headers
    });
    return response.resource;
  } catch (error: any) {
    console.error(`PagerDuty API Error [${method} ${endpoint}]:`, error.response?.data || error.message);
    throw error;
  }
};

/**
 * Common Actions
 */

export const resolveIncident = async (incidentId: string, resolutionReason: string) => {
  console.log(`Resolving incident ${incidentId}: ${resolutionReason}`);
  return callPD(`/incidents/${incidentId}`, 'PUT', {
    incident: {
      type: 'incident_reference',
      status: 'resolved',
      resolution: resolutionReason
    }
  });
};

export const acknowledgeIncident = async (incidentId: string) => {
  console.log(`Acknowledging incident ${incidentId}`);
  return callPD(`/incidents/${incidentId}`, 'PUT', {
    incident: {
      type: 'incident_reference',
      status: 'acknowledged'
    }
  });
};

export const mergeIncidents = async (targetIncidentId: string, sourceIncidentIds: string[]) => {
  console.log(`Merging incidents [${sourceIncidentIds.join(', ')}] into ${targetIncidentId}`);
  const source_incidents = sourceIncidentIds.map(id => ({ id, type: 'incident_reference' }));
  
  return callPD(`/incidents/${targetIncidentId}/merge`, 'POST', {
    source_incidents
  });
};

export const updateIncident = async (incidentId: string, updates: Record<string, any>) => {
  console.log(`Updating incident ${incidentId} with:`, updates);
  return callPD(`/incidents/${incidentId}`, 'PUT', {
    incident: {
      type: 'incident_reference',
      ...updates
    }
  });
};

export const getActiveIncidents = async (serviceIds?: string[]) => {
  let endpoint = '/incidents?statuses[]=triggered&statuses[]=acknowledged';
  if (serviceIds && serviceIds.length > 0) {
    serviceIds.forEach(id => {
      endpoint += `&service_ids[]=${id}`;
    });
  }
  const response = await callPD(endpoint, 'GET');
  // the pdjs client returns the array of resources under `resource` or directly depending on generic typing
  return response;
};
