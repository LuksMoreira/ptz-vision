package com.ptzvision.android;

import android.app.*;
import android.os.*;
import android.webkit.*;
import android.view.*;
import android.graphics.Color;
import android.net.Uri;
import android.content.Intent;
import org.json.JSONObject;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicInteger;

public final class MainActivity extends Activity {
    private WebView web;
    private Controller controller;
    private final ExecutorService worker=Executors.newSingleThreadExecutor();
    private final ScheduledExecutorService watchdog=Executors.newSingleThreadScheduledExecutor();
    private final AtomicInteger generation=new AtomicInteger();
    private volatile boolean active;
    @Override public void onCreate(Bundle state){
        super.onCreate(state);getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        getWindow().setStatusBarColor(Color.rgb(14,19,23));getWindow().setNavigationBarColor(Color.rgb(14,19,23));
        if(Build.VERSION.SDK_INT>=35)getWindow().setDecorFitsSystemWindows(true);
        try{controller=new Controller(this);}catch(Exception e){new AlertDialog.Builder(this).setTitle("PTZ Vision").setMessage("Não foi possível abrir as configurações: "+Controller.message(e)).setPositiveButton("Fechar",(d,w)->finish()).show();return;}
        web=new WebView(this);web.setBackgroundColor(Color.rgb(14,19,23));
        web.getSettings().setJavaScriptEnabled(true);web.getSettings().setDomStorageEnabled(false);
        web.getSettings().setAllowFileAccess(false);web.getSettings().setAllowContentAccess(false);
        web.getSettings().setSupportMultipleWindows(false);web.getSettings().setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        web.setWebChromeClient(new WebChromeClient());
        web.setWebViewClient(new WebViewClient(){
            @Override public WebResourceResponse shouldInterceptRequest(WebView v,WebResourceRequest r){
                Uri u=r.getUrl();if(u.toString().equals("https://ptzvision.local/"))try{return new WebResourceResponse("text/html","UTF-8",getAssets().open("painel.html"));}catch(Exception ignored){}
                return new WebResourceResponse("text/plain","UTF-8",new java.io.ByteArrayInputStream(new byte[0]));
            }
            @Override public boolean shouldOverrideUrlLoading(WebView v,WebResourceRequest r){return true;}
        });
        web.addJavascriptInterface(new Bridge(),"PtzAndroid");
        web.setOnApplyWindowInsetsListener((v,insets)->{v.setPadding(insets.getSystemWindowInsetLeft(),insets.getSystemWindowInsetTop(),insets.getSystemWindowInsetRight(),insets.getSystemWindowInsetBottom());return insets.consumeSystemWindowInsets();});
        setContentView(web);web.loadUrl("https://ptzvision.local/");
        watchdog.scheduleWithFixedDelay(()->controller.expire(),200,200,TimeUnit.MILLISECONDS);
    }
    public final class Bridge {
        @JavascriptInterface public void request(String id,String url,boolean post){
            if(id.length()>20||!id.matches("[0-9]+"))return;
            int epoch=generation.get();
            worker.execute(()->{
                try{
                    if(post&&(!active||epoch!=generation.get())&&!url.startsWith("/stop")&&!url.startsWith("/release"))throw new Exception("Aplicativo em pausa. Tente novamente.");
                    JSONObject result=controller.handle(url,post);reply(id,result,true);
                }catch(Exception e){try{reply(id,new JSONObject().put("error",Controller.message(e)),false);}catch(Exception ignored){}}
            });
        }
        @JavascriptInterface public void openCamera(){
            worker.execute(()->{try{String host=controller.handle("/settings",false).getString("camera");runOnUiThread(()->{try{startActivity(new Intent(Intent.ACTION_VIEW,Uri.parse("http://"+host+"/")));}catch(Exception ignored){}});}catch(Exception ignored){}});
        }
    }
    private void reply(String id,JSONObject result,boolean ok){String script="window.ptzReply("+JSONObject.quote(id)+","+result.toString()+","+ok+")";runOnUiThread(()->{if(web!=null)web.evaluateJavascript(script,null);});}
    @Override protected void onResume(){super.onResume();active=true;if(web!=null)web.onResume();}
    @Override protected void onPause(){active=false;generation.incrementAndGet();if(web!=null){web.evaluateJavascript("window.dispatchEvent(new Event('blur'))",null);web.onPause();}if(controller!=null)worker.execute(()->{try{controller.stop();}catch(Exception ignored){}});super.onPause();}
    @Override public void onBackPressed(){if(web!=null)web.evaluateJavascript("(()=>{if(document.querySelector('#controlsView').hidden){document.querySelector('[aria-controls=controlsView]').click();return true;}return false;})()",result->{if(!"true".equals(result))finish();});else super.onBackPressed();}
    @Override protected void onDestroy(){active=false;generation.incrementAndGet();watchdog.shutdown();worker.shutdown();if(web!=null){web.removeJavascriptInterface("PtzAndroid");web.destroy();web=null;}super.onDestroy();}
}
