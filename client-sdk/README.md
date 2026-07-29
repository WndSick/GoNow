# GoNow Frontend API Integration Layer

This directory contains the fully strongly-typed API client wrapper tailored to the Node.js + Express backend. 

It handles:
1. Universal request configuration (`fetch` based).
2. Global Authorization Token Injection and 401 error handling.
3. Guaranteed JSON structure wrapper formatting (Normalizing Backend `<HttpError>` Responses into Standard Objects).
4. Direct mappings to the exact endpoint payloads exposed by the controllers.

## 🗺️ API Route Map

| Method | Endpoint | Service Location | Request Body / Query | Description |
| :--- | :--- | :--- | :--- | :--- |
| **POST** | `/auth/login` | `auth.login` | `{ email, name }` | Registers/logs in user. |
| **POST** | `/activity/create` | `activity.createActivity` | `{ title, type, lat, lng, time, minPeople, maxPeople }` | Creates a new Hyperlocal Activity. |
| **POST** | `/activity/join` | `activity.joinActivity` | `{ activityId }` | User joins an activity. |
| **POST** | `/activity/leave` | `activity.leaveActivity` | `{ activityId }` | User leaves an activity. |
| **GET** | `/activity/nearby` | `activity.getNearbyActivities` | `?lat&lng&radiusKm&limit&cursor&statuses[]` | Fetches proximity-based activities. |
| **GET** | `/activity/boosted` | `activity.getBoostedActivities`| none | Fetches boosted visibility activities. |
| **POST** | `/match/queue` | `match.joinQueue` | `{ activityType, geohash, lat, lng, startTime, endTime, minPeople, maxPeople }` | Enter the matching engine queue. |
| **POST** | `/match/find` | `match.findMatches` | same as queue | Force polling for available matches. |
| **POST** | `/decision/propose`| `decision.proposeOption` | `{ activityId, time, location }` | Submit a time/location proposal for voting. |
| **POST** | `/decision/vote` | `decision.voteOption` | `{ activityId, optionId }` | Cast vote on a proposed option. |
| **POST** | `/decision/finalize`| `decision.finalizeDecision` | `{ activityId }` | Locks decisions into confirmed state. |
| **POST** | `/checkin` | `checkin.checkIn` | `{ activityId, lat, lng }` | Performs geo-verified check-in. |
| **POST** | `/checkin/validate`| `checkin.peerValidate` | `{ activityId, targetUserId }` | Peer-to-peer visual confirmation of attendance. |
| **POST** | `/commit` | `commit.lockCommitment` | `{ activityId, amount }` | Escrow a financial commitment deposit. |

---

## 🚀 Example Frontend Usage

You can use the API either directly via the service objects or via Custom React Hooks (provided in `src/hooks/useApi.ts`).

### Example 1: Direct Service API Call

```tsx
import GoNowAPI from 'frontend-api/src';

async function handleLogin() {
  const result = await GoNowAPI.auth.login({
    email: 'test@example.com',
    name: 'Anish'
  });

  // Safe error checking
  if (!result.success) {
    console.error("Login failed:", result.error);
    return;
  }

  // Token is auto-stored in localStorage and attached to future requests
  console.log("Logged in:", result.data.user);
}
```

### Example 2: React Hooks Approach

Wrapping endpoints inside hooks allows simple component bindings.

```tsx
import React from 'react';
import { useNearbyActivities, useJoinActivity } from 'frontend-api/src/hooks/useApi';

export const NearbyFeed = () => {
  // Uses built-in custom hook to fetch activities automatically
  const { activities, loading, error, refetch } = useNearbyActivities({ 
    lat: 37.7749, 
    lng: -122.4194, 
    radiusKm: 5 
  });
  
  const { joinActivity, loading: joining } = useJoinActivity();

  if (loading) return <div>Loading...</div>;
  if (error) return <div>Error fetching: {error}</div>;

  const handleJoin = async (id: string) => {
    const response = await joinActivity(id);
    if (response.success) {
      alert("Joined successfully!");
      refetch();
    } else {
      alert("Failed to join: " + response.error);
    }
  };

  return (
    <ul>
      {activities.map(act => (
        <li key={act.id}>
          {act.title}
          <button onClick={() => handleJoin(act.id)} disabled={joining}>
            Join
          </button>
        </li>
      ))}
    </ul>
  );
};
```
