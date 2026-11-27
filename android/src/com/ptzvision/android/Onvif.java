package com.ptzvision.android;

import java.io.*;
import java.net.*;
import javax.xml.parsers.*;
import org.w3c.dom.*;

/** ONVIF Profile S media and PTZ services, using advertised endpoints. */
public final class Onvif {
    private final String device,host,requestedProfile;
    private final CameraHttp http;
    private String media,ptz,profile,mediaProfile;
    private boolean movingPan,movingZoom;
    public Onvif(String device,String profile,String user,String password)throws Exception{
        this.device=device;host=new URL(device).getHost();requestedProfile=profile;http=new CameraHttp(user,password);
    }
    private static Element first(Element root,String name){NodeList l=root.getElementsByTagNameNS("*",name);return l.getLength()==0?null:(Element)l.item(0);}
    private static String text(Element root,String name)throws IOException{Element e=first(root,name);if(e==null)throw new IOException("Resposta ONVIF sem "+name);return e.getTextContent();}
    private Element soap(String endpoint,String ns,String command,String inner)throws Exception{
        String body="<s:Envelope xmlns:s='http://www.w3.org/2003/05/soap-envelope' xmlns:t='http://www.onvif.org/ver10/schema'><s:Header>"+http.security()+"</s:Header><s:Body><p:"+command+" xmlns:p='"+ns+"'>"+inner+"</p:"+command+"></s:Body></s:Envelope>";
        String result=http.request(endpoint,ns+"/"+command,body);
        if(result.toUpperCase(java.util.Locale.ROOT).contains("<!DOCTYPE")||result.contains("<!ENTITY"))throw new IOException("XML ONVIF inválido.");
        DocumentBuilderFactory factory=DocumentBuilderFactory.newInstance();factory.setNamespaceAware(true);factory.setExpandEntityReferences(false);
        Element root=factory.newDocumentBuilder().parse(new ByteArrayInputStream(result.getBytes("UTF-8"))).getDocumentElement();
        if(first(root,"Fault")!=null)throw new IOException("A câmera recusou a operação ONVIF. Confira perfil, credenciais e relógio.");
        return root;
    }
    private String endpoint(Element capabilities,String service)throws Exception{
        Element e=first(capabilities,service);if(e==null)throw new IOException("A câmera não oferece o serviço ONVIF "+service);
        URL url=new URL(text(e,"XAddr"));
        if(!url.getHost().equals(host)||url.getUserInfo()!=null||(!url.getProtocol().equals("http")&&!url.getProtocol().equals("https")))throw new IOException("O serviço ONVIF anunciou outro endereço. Configure o IP anunciado pela câmera.");
        return url.toString();
    }
    private void open()throws Exception{
        if(mediaProfile!=null)return;
        Element caps=soap(device,"http://www.onvif.org/ver10/device/wsdl","GetCapabilities","<p:Category>All</p:Category>");
        media=endpoint(caps,"Media");
        if(first(caps,"PTZ")!=null)ptz=endpoint(caps,"PTZ");
        Element profiles=soap(media,"http://www.onvif.org/ver10/media/wsdl","GetProfiles","");
        NodeList list=profiles.getElementsByTagNameNS("*","Profiles");
        String firstMedia=null;
        for(int i=0;i<list.getLength();i++){
            Element e=(Element)list.item(i);String token=e.getAttribute("token");
            if(token.isEmpty())continue;
            if(firstMedia==null)firstMedia=token;
            if(requestedProfile.isEmpty()||token.equals(requestedProfile)){
                if(!requestedProfile.isEmpty())mediaProfile=token;
                if(first(e,"PTZConfiguration")!=null){profile=token;break;}
            }
        }
        if(mediaProfile==null)mediaProfile=profile!=null?profile:requestedProfile.isEmpty()?firstMedia:null;
        if(mediaProfile==null)throw new IOException("Perfil de vídeo ONVIF indisponível. Confira o token.");
    }
    private String token(String value){return "<p:ProfileToken>"+CameraHttp.xml(value)+"</p:ProfileToken>";}
    private Element call(String name,String body)throws Exception{open();if(ptz==null||profile==null)throw new IOException("Nenhum perfil ONVIF com PTZ.");return soap(ptz,"http://www.onvif.org/ver20/ptz/wsdl",name,token(profile)+body);}
    public double[] position()throws Exception{
        Element status=call("GetStatus","");Element p=first(status,"Position");
        if(p==null)return null;Element xy=first(p,"PanTilt"),z=first(p,"Zoom");if(xy==null||z==null)return null;
        double[] v={Double.parseDouble(xy.getAttribute("x")),Double.parseDouble(xy.getAttribute("y")),Double.parseDouble(z.getAttribute("x"))};
        for(double n:v)if(!Double.isFinite(n))throw new IOException("Posição ONVIF inválida.");return v;
    }
    public void move(String axis,String direction,int speed)throws Exception{
        if(axis.equals("focus")) {if(direction.equals("stop"))return;throw new IOException("Foco indisponível neste modo ONVIF.");}
        if(direction.equals("stop")){call("Stop","<p:PanTilt>"+axis.equals("pan")+"</p:PanTilt><p:Zoom>"+axis.equals("zoom")+"</p:Zoom>");return;}
        double v=speed/(axis.equals("pan")?18.0:7.0);
        String velocity=axis.equals("zoom")?"<t:Zoom x='"+(direction.equals("in")?v:-v)+"'/>":"<t:PanTilt x='"+(direction.equals("left")?-v:direction.equals("right")?v:0)+"' y='"+(direction.equals("down")?-v:direction.equals("up")?v:0)+"'/>";
        call("ContinuousMove","<p:Velocity>"+velocity+"</p:Velocity><p:Timeout>PT1.5S</p:Timeout>");
    }
    private void stopAxes(boolean pan,boolean zoom)throws Exception{
        call("Stop","<p:PanTilt>"+pan+"</p:PanTilt><p:Zoom>"+zoom+"</p:Zoom>");
        if(pan)movingPan=false;
        if(zoom)movingZoom=false;
    }
    public void stop()throws Exception{stopAxes(true,true);}
    public void vector(double x,double y,double z)throws Exception{
        boolean pan=x!=0||y!=0,zoom=z!=0;
        if(!pan&&!zoom){stop();return;}
        boolean stopPan=movingPan&&!pan,stopZoom=movingZoom&&!zoom;
        if(stopPan||stopZoom)stopAxes(stopPan,stopZoom);
        String velocity=(pan?"<t:PanTilt x='"+x+"' y='"+y+"'/>":"")+(zoom?"<t:Zoom x='"+z+"'/>":"");
        call("ContinuousMove","<p:Velocity>"+velocity+"</p:Velocity><p:Timeout>PT1.5S</p:Timeout>");
        movingPan=pan;
        movingZoom=zoom;
    }
    public void recall(double[] v)throws Exception{call("AbsoluteMove","<p:Position><t:PanTilt x='"+v[0]+"' y='"+v[1]+"'/><t:Zoom x='"+v[2]+"'/></p:Position>");}
    public String stream()throws Exception{open();return text(soap(media,"http://www.onvif.org/ver10/media/wsdl","GetStreamUri","<p:StreamSetup><t:Stream>RTP-Unicast</t:Stream><t:Transport><t:Protocol>RTSP</t:Protocol></t:Transport></p:StreamSetup>"+token(mediaProfile)),"Uri");}
    public String snapshotUrl()throws Exception{
        open();
        String ns="http://www.onvif.org/ver10/media/wsdl";
        URL url=new URL(text(soap(media,ns,"GetSnapshotUri",token(mediaProfile)),"Uri"));
        if(!host.equals(url.getHost())||url.getUserInfo()!=null||!java.util.Arrays.asList("http","https").contains(url.getProtocol()))
            throw new IOException("A câmera anunciou um endereço de imagem diferente do IP configurado.");
        return url.toString();
    }
    public byte[] snapshot(String url)throws Exception{
        byte[] jpeg=http.requestBytes(url,null,null);
        if(jpeg.length<4||(jpeg[0]&255)!=255||(jpeg[1]&255)!=216)throw new IOException("A câmera não enviou uma imagem JPEG.");
        return jpeg;
    }
}
