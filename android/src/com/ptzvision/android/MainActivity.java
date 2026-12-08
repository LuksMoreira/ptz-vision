package com.ptzvision.android;

import android.app.*;
import android.os.*;
import android.webkit.*;
import android.view.*;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Color;
import android.graphics.Matrix;
import android.graphics.SurfaceTexture;
import androidx.media3.common.MediaItem;
import androidx.media3.common.C;
import androidx.media3.common.Player;
import androidx.media3.common.PlaybackException;
import androidx.media3.common.VideoSize;
import androidx.media3.exoplayer.ExoPlayer;
import androidx.media3.exoplayer.DefaultRenderersFactory;
import androidx.media3.exoplayer.DefaultLoadControl;
import androidx.media3.exoplayer.rtsp.RtspMediaSource;
import android.net.Uri;
import android.content.Intent;
import org.json.JSONObject;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicInteger;

public final class MainActivity extends Activity {
    private WebView web;
    private TextureView video;
    private ImageView previewImage;
    private ExoPlayer player;
    private Surface surface;
    private String pendingSource;
    private volatile boolean previewWanted;
    private long lastPcFrameId;
    private int videoWidth,videoHeight;
    private Controller controller;
    private UpdateChecker updateChecker;
    private final ScheduledExecutorService updateWorker=Executors.newSingleThreadScheduledExecutor();
    private final ExecutorService discoveryWorker=Executors.newSingleThreadExecutor();
    private final ScheduledExecutorService previewWorker=Executors.newSingleThreadScheduledExecutor();
    private final java.util.concurrent.atomic.AtomicBoolean updateQueued=new java.util.concurrent.atomic.AtomicBoolean();
    private final Handler ui=new Handler(Looper.getMainLooper());
    private final ExecutorService worker=Executors.newSingleThreadExecutor();
    private final ScheduledExecutorService watchdog=Executors.newSingleThreadScheduledExecutor();
    private final AtomicInteger generation=new AtomicInteger(),previewGeneration=new AtomicInteger();
    private final AtomicInteger pairingGeneration=new AtomicInteger();
    private volatile boolean active;
    private Runnable videoTimeout;

    @Override public void onCreate(Bundle state){
        super.onCreate(state);getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_FULLSCREEN|View.SYSTEM_UI_FLAG_HIDE_NAVIGATION|View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY|View.SYSTEM_UI_FLAG_LAYOUT_STABLE|View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN|View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);
        if(Build.VERSION.SDK_INT>=28){WindowManager.LayoutParams params=getWindow().getAttributes();params.layoutInDisplayCutoutMode=WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;getWindow().setAttributes(params);}
        try{controller=new Controller(this);}catch(Exception e){new AlertDialog.Builder(this).setTitle("PTZ Vision").setMessage("NÃ£o foi possÃ­vel abrir as configuraÃ§Ãµes: "+Controller.message(e)).setPositiveButton("Fechar",(d,w)->finish()).show();return;}
        FrameLayout root=new FrameLayout(this);root.setBackgroundColor(Color.rgb(32,40,56));
        video=new TextureView(this);video.setAlpha(0);root.addView(video,new FrameLayout.LayoutParams(-1,-1));
        previewImage=new ImageView(this);previewImage.setScaleType(ImageView.ScaleType.FIT_CENTER);
        root.addView(previewImage,new FrameLayout.LayoutParams(-1,-1));
        video.setSurfaceTextureListener(new TextureView.SurfaceTextureListener(){
            public void onSurfaceTextureAvailable(SurfaceTexture t,int w,int h){surface=new Surface(t);if(pendingSource!=null&&active)play(pendingSource,previewGeneration.get());}
            public void onSurfaceTextureSizeChanged(SurfaceTexture t,int w,int h){fitVideo();}
            public boolean onSurfaceTextureDestroyed(SurfaceTexture t){releasePlayer();if(surface!=null){surface.release();surface=null;}return true;}
            public void onSurfaceTextureUpdated(SurfaceTexture t){}
        });
        try{updateChecker=new UpdateChecker(this);}catch(Exception ignored){}
        web=new WebView(this);web.setBackgroundColor(Color.TRANSPARENT);
        web.getSettings().setJavaScriptEnabled(true);web.getSettings().setDomStorageEnabled(false);
        web.getSettings().setAllowFileAccess(false);web.getSettings().setAllowContentAccess(false);
        web.getSettings().setSupportMultipleWindows(false);web.getSettings().setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        web.setWebChromeClient(new WebChromeClient());
        web.setWebViewClient(new WebViewClient(){
            @Override public WebResourceResponse shouldInterceptRequest(WebView v,WebResourceRequest r){
                if(r.getUrl().toString().equals("https://ptzvision.local/"))try{return new WebResourceResponse("text/html","UTF-8",getAssets().open("painel.html"));}catch(Exception ignored){}
                if(r.getUrl().toString().equals("https://ptzvision.local/updates-ui.js")||r.getUrl().toString().equals("https://ptzvision.local/motion-ui.js")||r.getUrl().toString().equals("https://ptzvision.local/axis-magnet.js")||r.getUrl().toString().equals("https://ptzvision.local/layout-editor.js")||r.getUrl().toString().equals("https://ptzvision.local/layout-editor.css"))try{
                    String name=r.getUrl().getLastPathSegment();return new WebResourceResponse(name.endsWith(".js")?"text/javascript":"text/css","UTF-8",getAssets().open(name));
                }catch(Exception ignored){}
                return new WebResourceResponse("text/plain","UTF-8",new java.io.ByteArrayInputStream(new byte[0]));
            }
            @Override public boolean shouldOverrideUrlLoading(WebView v,WebResourceRequest r){return true;}
        });
        web.addJavascriptInterface(new Bridge(),"PtzAndroid");root.addView(web,new FrameLayout.LayoutParams(-1,-1));
        root.setOnApplyWindowInsetsListener((v,insets)->{
            int left=insets.getSystemWindowInsetLeft(),top=insets.getSystemWindowInsetTop(),right=insets.getSystemWindowInsetRight(),bottom=insets.getSystemWindowInsetBottom();
            if(Build.VERSION.SDK_INT>=28&&insets.getDisplayCutout()!=null){left=Math.max(left,insets.getDisplayCutout().getSafeInsetLeft());top=Math.max(top,insets.getDisplayCutout().getSafeInsetTop());right=Math.max(right,insets.getDisplayCutout().getSafeInsetRight());bottom=Math.max(bottom,insets.getDisplayCutout().getSafeInsetBottom());}
            web.setPadding(left,top,right,bottom);return insets.consumeSystemWindowInsets();
        });
        setContentView(root);web.loadUrl("https://ptzvision.local/");
        updateWorker.scheduleWithFixedDelay(()->{if(active)queueUpdate(false);},1,1,TimeUnit.MINUTES);
        watchdog.scheduleWithFixedDelay(()->controller.expire(),200,200,TimeUnit.MILLISECONDS);
    }
    private void queueUpdate(boolean force){
        if(updateChecker==null||updateWorker.isShutdown()||!updateQueued.compareAndSet(false,true))return;
        try{updateWorker.execute(()->{JSONObject result;try{result=updateChecker.check(force);}finally{updateQueued.set(false);}runOnUiThread(()->{if(web!=null)web.evaluateJavascript("window.ptzUpdatesState&&window.ptzUpdatesState("+result.toString()+")",null);});});}catch(RejectedExecutionException ignored){updateQueued.set(false);}
    }
    public final class Bridge {
        @JavascriptInterface public String updatesRead(){return updateChecker==null?"{}":updateChecker.read().toString();}
        @JavascriptInterface public String updatesSetEnabled(boolean enabled){try{return updateChecker.configure(enabled).toString();}catch(Exception e){return "{\"message\":\"Não foi possível salvar a preferência.\"}";}}
        @JavascriptInterface public void updatesCheck(){queueUpdate(true);}
        @JavascriptInterface public void updatesOpen(){if(updateChecker==null)return;String url=updateChecker.releaseUrl();if(!url.isEmpty())runOnUiThread(()->{try{startActivity(new Intent(Intent.ACTION_VIEW,Uri.parse(url)));}catch(Exception ignored){}});}
        @JavascriptInterface public void request(String id,String url,boolean post){
            if(id.length()>20||!id.matches("[0-9]+"))return;
            if (post && "/discover-pc".equals(url)) {
                discoveryWorker.execute(()->{
                    try{reply(id,PcLink.discover(),true);}
                    catch(Exception e){answerError(id,e);}
                });
                return;
            }
            if (post && "/discover".equals(url)) {
                discoveryWorker.execute(()->{
                    try{reply(id,CameraDiscovery.scan(MainActivity.this),true);}
                    catch(Exception e){try{reply(id,new JSONObject().put("error",Controller.message(e)),false);}catch(Exception ignored){}}
                });
                return;
            }
            int epoch=generation.get();
            worker.execute(()->{
                try{
                    if(post&&(!active||epoch!=generation.get())&&!url.startsWith("/stop")&&!url.startsWith("/release"))throw new Exception("Aplicativo em pausa. Tente novamente.");
                    reply(id,controller.handle(url,post),true);
                }catch(Exception e){try{reply(id,new JSONObject().put("error",Controller.message(e)),false);}catch(Exception ignored){}}
            });
        }
        @JavascriptInterface public void pairPc(String id,String host,int port){
            if(id==null||!id.matches("[0-9]{1,20}"))return;
            int epoch=pairingGeneration.incrementAndGet();
            discoveryWorker.execute(()->{
                try{
                    String key=PcLink.pair(host,port,code->runOnUiThread(()->{
                        if(web!=null&&active&&epoch==pairingGeneration.get())web.evaluateJavascript("window.ptzPairCode&&window.ptzPairCode("+JSONObject.quote(code)+")",null);
                    }),()->active&&epoch==pairingGeneration.get());
                    worker.execute(()->{
                        if(!active||epoch!=pairingGeneration.get()){answerError(id,new Exception("Pareamento cancelado."));return;}
                        try{
                            JSONObject result=controller.handle("/settings?mode=pc&host="+host+"&port="+port+"&password="+key,true);
                            reply(id,result,true);
                        }catch(Exception e){answerError(id,e);}
                    });
                }catch(Exception e){answerError(id,e);}
            });
        }
        @JavascriptInterface public void cancelPair(){pairingGeneration.incrementAndGet();}
        @JavascriptInterface public String themeRead(){return getSharedPreferences("appearance",MODE_PRIVATE).getString("theme","dark");}
        @JavascriptInterface public void themeWrite(String value){if("dark".equals(value)||"light".equals(value))getSharedPreferences("appearance",MODE_PRIVATE).edit().putString("theme",value).apply();}
        @JavascriptInterface public String controlLayoutRead(){return getSharedPreferences("control-layout",MODE_PRIVATE).getString("profiles","{}");}
        @JavascriptInterface public boolean controlLayoutWrite(String value){
            if(value==null||value.length()>8192)return false;
            try{new JSONObject(value);return getSharedPreferences("control-layout",MODE_PRIVATE).edit().putString("profiles",value).commit();}
            catch(Exception e){return false;}
        }
        @JavascriptInterface public void previewStart(){runOnUiThread(()->startPreview());}
        @JavascriptInterface public void previewStop(){runOnUiThread(()->{previewWanted=false;previewGeneration.incrementAndGet();pendingSource=null;releasePlayer();clearPreviewImage();videoEvent("idle","Preview parado.");});}
        @JavascriptInterface public void previewBounds(double x,double y,double width,double height,double viewport){
            runOnUiThread(()->{
                if(web==null||video==null)return;
                FrameLayout.LayoutParams bounds=new FrameLayout.LayoutParams(-1,-1);
                if(viewport>0&&width>0&&height>0){
                    double scale=(web.getWidth()-web.getPaddingLeft()-web.getPaddingRight())/viewport;
                    bounds.width=Math.max(1,(int)Math.round(width*scale));
                    bounds.height=Math.max(1,(int)Math.round(height*scale));
                    bounds.leftMargin=web.getPaddingLeft()+(int)Math.round(x*scale);
                    bounds.topMargin=web.getPaddingTop()+(int)Math.round(y*scale);
                }
                video.setLayoutParams(bounds);
                previewImage.setLayoutParams(new FrameLayout.LayoutParams(bounds));
            });
        }
        @JavascriptInterface public void openCamera(){worker.execute(()->{try{String host=controller.handle("/settings",false).getString("camera");runOnUiThread(()->{try{startActivity(new Intent(Intent.ACTION_VIEW,Uri.parse("http://"+host+"/")));}catch(Exception ignored){}});}catch(Exception ignored){}});}
    }
    private void startPreview(){
        if(!active||controller==null)return;
        previewWanted=true;lastPcFrameId=0;int epoch=previewGeneration.incrementAndGet();pendingSource=null;releasePlayer();clearPreviewImage();
        videoEvent("loading","Conectando ao vÃ­deoâ€¦");
        previewWorker.execute(()->{
            try{
                Controller.PreviewRequest pc=controller.pcPreview();
                if(pc!=null){
                    String session=pc.request("/live/start?mobile=true",true).getString("video").split("session=",2)[1];
                    if(!session.matches("[0-9a-f-]{36}"))throw new java.io.IOException("Sessão de vídeo inválida.");
                    pollPcFrame(pc,session,epoch);
                    return;
                }
                String source=controller.previewSource();runOnUiThread(()->{if(previewActive(epoch)){pendingSource=source;if(surface!=null)play(source,epoch);}});
            }catch(Exception e){
                try{if(controller.pcPreview()!=null){previewError(epoch,"Preview do PC indisponível. Atualize o PTZ Vision no PC e confira a fonte de vídeo. "+Controller.message(e));return;}}
                catch(Exception ignored){}
                fallbackPreview(epoch,Controller.message(e));
            }
        });
    }
    private boolean previewActive(int epoch){return active&&previewWanted&&epoch==previewGeneration.get();}
    private void previewError(int epoch,String message){
        runOnUiThread(()->{if(previewActive(epoch)){clearPreviewImage();videoEvent("error",message);}});
    }
    private void publishFrame(int epoch,String jpeg){
        publishFrame(epoch,java.util.Base64.getDecoder().decode(jpeg));
    }
    private void publishFrame(int epoch,byte[] jpeg){
        Bitmap bitmap=BitmapFactory.decodeByteArray(jpeg,0,jpeg.length);
        if(bitmap==null)return;
        runOnUiThread(()->{if(previewActive(epoch)){
            boolean first=previewImage.getDrawable()==null;
            previewImage.setImageBitmap(bitmap);
            if(first)videoEvent("live","Ao vivo");
        }else bitmap.recycle();});
    }
    private void pollPcFrame(Controller.PreviewRequest pc,String session,int epoch){
        pollPcFrame(pc,session,epoch,0);
    }
    private void pollPcFrame(Controller.PreviewRequest pc,String session,int epoch,int failures){
        if(!previewActive(epoch))return;
        try{
            JSONObject frame=pc.request("/live/frame?session="+session,false);
            if("error".equals(frame.optString("state"))){
                previewError(epoch,frame.optString("failure")+" Se estiver usando USB, inicie a Câmera virtual do OBS.");
                return;
            }
            String jpeg=frame.optString("jpeg","");
            long frameId=frame.optLong("frameId",0);
            if(!jpeg.isEmpty()&&!"null".equals(jpeg)&&(frameId==0||frameId!=lastPcFrameId)){
                lastPcFrameId=frameId;publishFrame(epoch,jpeg);
            }
            previewWorker.schedule(()->pollPcFrame(pc,session,epoch),85,TimeUnit.MILLISECONDS);
        }catch(Exception e){
            if(previewActive(epoch)&&failures<5)previewWorker.schedule(()->pollPcFrame(pc,session,epoch,failures+1),Math.min(2000,300*(failures+1)),TimeUnit.MILLISECONDS);
            else previewError(epoch,Controller.message(e));
        }
    }
    private void fallbackPreview(int epoch,String reason){
        if(!previewActive(epoch))return;
        runOnUiThread(()->{if(previewActive(epoch))pendingSource=null;});
        previewWorker.execute(()->{
            if(!previewActive(epoch))return;
            try{
                Onvif camera=controller.snapshotCamera();
                if(camera==null){previewError(epoch,reason);return;}
                String url=camera.snapshotUrl();
                pollSnapshot(camera,url,epoch);
            }catch(Exception e){previewError(epoch,"O vídeo RTSP e a imagem ONVIF não abriram. "+Controller.message(e));}
        });
    }
    private void pollSnapshot(Onvif camera,String url,int epoch){
        if(!previewActive(epoch))return;
        try{
            publishFrame(epoch,camera.snapshot(url));
            previewWorker.schedule(()->pollSnapshot(camera,url,epoch),650,TimeUnit.MILLISECONDS);
        }catch(Exception e){previewError(epoch,Controller.message(e));}
    }
    private void play(String source,int epoch){
        releasePlayer();ExoPlayer p=new ExoPlayer.Builder(this)
            .setRenderersFactory(new DefaultRenderersFactory(this).setEnableDecoderFallback(true))
            .setLoadControl(new DefaultLoadControl.Builder().setBufferDurationsMs(150,600,100,150).build()).build();player=p;
        final boolean[] rendered={false};
        p.setVolume(0);p.setVideoSurface(surface);
        p.setTrackSelectionParameters(p.getTrackSelectionParameters().buildUpon().setTrackTypeDisabled(C.TRACK_TYPE_AUDIO,true).build());
        p.addListener(new Player.Listener(){
            @Override public void onVideoSizeChanged(VideoSize size){if(player==p){videoWidth=size.width;videoHeight=size.height;fitVideo();}}
            @Override public void onRenderedFirstFrame(){if(player==p&&previewActive(epoch)){rendered[0]=true;video.setAlpha(1);cancelVideoTimeout();videoEvent("live","Ao vivo · RTSP TCP");}}
            @Override public void onPlaybackStateChanged(int state){
                if(player!=p)return;
                if(state==Player.STATE_BUFFERING)videoEvent("loading","Aguardando vídeo por TCP…");
                else if(state==Player.STATE_READY&&rendered[0])videoEvent("live","Ao vivo · RTSP TCP");
                else if(state==Player.STATE_ENDED){releasePlayer();videoEvent("error","O vídeo foi encerrado. Toque em Reconectar.");}
            }
            @Override public void onPlayerError(PlaybackException error){if(player==p){releasePlayer();fallbackPreview(epoch,"Falha no RTSP TCP ("+error.getErrorCodeName()+"). Confira URL, credenciais e vídeo H.264.");}}
        });
        try{
            p.setMediaSource(new RtspMediaSource.Factory().setForceUseRtpTcp(true).setTimeoutMs(10000)
                .setUserAgent("PTZ-Vision/1.7.4").createMediaSource(MediaItem.fromUri(source)));
            p.prepare();p.play();
            videoTimeout=()->{if(player==p){releasePlayer();fallbackPreview(epoch,"Sem imagem após 20 segundos por RTSP TCP. Confira o Wi-Fi e o vídeo H.264 da câmera.");}};
            ui.postDelayed(videoTimeout,20000);
        }catch(Exception e){releasePlayer();fallbackPreview(epoch,"Não foi possível abrir o stream RTSP. Confira a configuração do vídeo.");}
    }
    private void fitVideo(){
        if(videoWidth<=0||videoHeight<=0||video.getWidth()==0||video.getHeight()==0)return;
        float ratio=(float)videoWidth/videoHeight,viewRatio=(float)video.getWidth()/video.getHeight();
        Matrix matrix=new Matrix();matrix.setScale(ratio<viewRatio?ratio/viewRatio:1,ratio>viewRatio?viewRatio/ratio:1,video.getWidth()/2f,video.getHeight()/2f);video.setTransform(matrix);
    }
    private void cancelVideoTimeout(){if(videoTimeout!=null){ui.removeCallbacks(videoTimeout);videoTimeout=null;}}
    private void releasePlayer(){cancelVideoTimeout();if(video!=null)video.setAlpha(0);if(player!=null){ExoPlayer old=player;player=null;old.clearVideoSurface();old.release();}}
    private void videoEvent(String state,String message){if(web!=null)web.evaluateJavascript("window.ptzVideo&&window.ptzVideo("+JSONObject.quote(state)+","+JSONObject.quote(message)+")",null);}
    private void clearPreviewImage(){if(previewImage!=null)previewImage.setImageDrawable(null);}
    private void reply(String id,JSONObject result,boolean ok){String script="window.ptzReply("+JSONObject.quote(id)+","+result.toString()+","+ok+")";runOnUiThread(()->{if(web!=null)web.evaluateJavascript(script,null);});}
    private void answerError(String id,Exception error){try{reply(id,new JSONObject().put("error",Controller.message(error)),false);}catch(Exception ignored){}}
    @Override protected void onResume(){super.onResume();active=true;queueUpdate(false);if(web!=null)web.onResume();if(previewWanted)startPreview();}
    @Override protected void onPause(){
        active=false;generation.incrementAndGet();previewGeneration.incrementAndGet();pairingGeneration.incrementAndGet();pendingSource=null;releasePlayer();clearPreviewImage();
        if(web!=null){web.evaluateJavascript("window.dispatchEvent(new Event('blur'))",null);web.onPause();}
        if(controller!=null)worker.execute(()->{try{controller.stop();}catch(Exception ignored){}});super.onPause();
    }
    @Override public void onBackPressed(){if(web!=null)web.evaluateJavascript("window.ptzBack?window.ptzBack():false",result->{if(!"true".equals(result))finish();});else super.onBackPressed();}
    @Override protected void onDestroy(){active=false;generation.incrementAndGet();previewGeneration.incrementAndGet();watchdog.shutdown();worker.shutdown();updateWorker.shutdownNow();discoveryWorker.shutdownNow();previewWorker.shutdownNow();releasePlayer();if(surface!=null){surface.release();surface=null;}if(web!=null){web.removeJavascriptInterface("PtzAndroid");web.destroy();web=null;}super.onDestroy();}
}

