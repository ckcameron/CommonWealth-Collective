// Only the loopback browser test server serves this fixture. The normal
// Vite production entry and container image never import or ship it.
import React from 'react'
import {createRoot} from 'react-dom/client'
import {VolunteerProfile} from '../../src/VolunteerWorkspace'
import {CommunityForum} from '../../src/CommunityForum'
import '../../src/styles.css'
import '../../src/CompactLayout.css'

const session={email:'synthetic@example.invalid',sub:'synthetic-test-subject',accessToken:'synthetic-test-token',reportedName:'Synthetic Volunteer'}
const forum=new URLSearchParams(window.location.search).get('view')==='forum'
createRoot(document.getElementById('root')!).render(forum?<CommunityForum session={session}/>:<VolunteerProfile session={session}/>)
