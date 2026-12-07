const isMobile = false;
const el = (
  <div>
    {isMobile ? <>
      <div>mobile</div>
    </> : <>
      <div>desktop</div>
    </>}
  </div>
);
