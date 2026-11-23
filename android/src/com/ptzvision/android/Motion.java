package com.ptzvision.android;

/** Joystick values use x=right, y=up, z=zoom in. Zero means stop. */
public final class Motion {
    public static double value(String text) {
        double n=Double.parseDouble(text);
        if(!Double.isFinite(n)||n < -1 || n > 1)throw new IllegalArgumentException("Joystick fora do intervalo.");
        return n;
    }
    private static int speed(double n){return Math.max(1,Math.min(18,(int)Math.round(Math.abs(n)*18)));}
    public static int[] pan(double x,double y){return new int[]{1,6,1,speed(x),speed(y),x<0?1:x>0?2:3,y>0?1:y<0?2:3};}
    public static int[] zoom(double z){return new int[]{1,4,7,z==0?0:(z>0?0x20:0x30)+Math.max(1,Math.min(7,(int)Math.round(Math.abs(z)*7)))};}
}
