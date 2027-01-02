const sources=[
 ['NCDOT project overview','https://www.ncdot.gov/projects/us-70-james-city/Pages/default.aspx'],
 ['September 2019 bid sheet (PDF)','https://connect.ncdot.gov/letting/Central%20Letting/09-10-2019%20Central%20Letting/ITEMC_190910.pdf'],
 ['Project schedule and FAQ','https://www.ncdot.gov/projects/us-70-james-city/Pages/frequently-asked-questions.aspx'],
 ['Interchange designs','https://www.ncdot.gov/projects/us-70-james-city/Pages/project-highlights.aspx'],
 ['North Carolina historical marker','https://www.dncr.nc.gov/blog/2023/12/07/james-city-c-64'],
 ['Historic road survey (PDF)','https://files.nc.gov/ncdcr/historic-preservation-office/PDFs/ER%2015-0988.pdf']
];
export const feature=`<aside class="wrap james-feature"><a href="/james-city"><span class="route-shield">US <b>70</b></span>
 <span><small>James City &nbsp; / &nbsp; Project guide</small><strong>When will construction on U.S. 70 be finished?</strong></span>
 <span class="read-next">Read the guide →</span></a></aside>`;
export const jamesCity=`<div class="wrap reader-layout">
<article class="station-story">
 <a class="desk-label" href="/local">Craven County Rewind &nbsp; / &nbsp; James City</a>
 <h1>When will U.S.&nbsp;70 in James City be finished?</h1>
 <div class="by-station">New Bern 29 TV &nbsp; · &nbsp; January 2, 2027</div>
 <div class="reader-buttons"><button type="button" class="share-story" hidden>Share</button><span role="status"></span></div>
 <p>The N.C. Department of Transportation expects to finish in <strong>mid-2028</strong>. The 5.1-mile project runs from the Neuse River Bridge to just beyond Thurman Road.</p>
 <dl class="story-facts dates-29">
  <div><dt>September 2019</dt><dd>NCDOT’s bid sheet lists May 15, 2024 as the final completion date. Individual bidders also proposed dates of their own.</dd></div>
  <div><dt>Spring 2022</dt><dd>Construction began, according to the state’s project FAQ.</dd></div>
  <div><dt>Mid-2028</dt><dd>The estimate on that FAQ as of January 2, 2027. The state hasn’t committed to a specific day there.</dd></div>
 </dl>
 <h2>What changes at your turn?</h2>
 <p>At Airport Road, through traffic on U.S. 70 will pass overhead. Local traffic will cross underneath.</p>
 <p>NCDOT plans ramps at Williams Road, Airport Road, Grantham Road, Taberna Way and Thurman Road. The roundabouts go on the local roads. Service roads will connect homes and businesses along the highway.</p>
 <section id="james-traffic" aria-labelledby="james-head"><h2 id="james-head">Road notices near James City</h2><div id="nearby"></div>
 <a class="return" href="/today#traffic">All Craven County road notices →</a></section>
 <h2>Before the barrels</h2>
 <p>Old Cherry Point Road follows part of the old U.S. 70 route. James City predates that road. North Carolina’s historical marker traces the community to the Trent River Settlement, founded in 1863 by people who had escaped slavery.</p>
 <p>Do you have a photo of James City before construction? You can <a href="/upload">send it to Craven County Rewind</a> and tell us where you took it.</p>
 <details class="reader-source"><summary>Documents behind this story</summary>${sources.map(([name,url])=>'<a href="'+url+'" target="_blank" rel="noopener noreferrer">'+name+' ↗</a>').join('')}</details>
</article>
<aside class="keep-reading">
 <h2>Plan your drive</h2><a href="#james-traffic">James City road notices</a><a href="/weather#radar">New Bern weather and radar</a>
 <a href="/today">Today &amp; Tomorrow</a><a href="/on-demand">More Craven County Rewind</a><a href="/contact">Send a question to the newsroom</a>
</aside>
</div>`;
